import crypto from 'node:crypto';
import express, { type Express } from 'express';
import {
  calculateCheckoutTotals,
  canAccessStore,
  normalizeSearchText,
  ROLE_PERMISSIONS,
  sanitizeClientAccount,
  sanitizeCustomer,
  sanitizeUser,
  searchCatalog,
  slugify,
  validateProductCompleteness,
  validatePromoCode,
  wouldCreateCategoryCycle,
} from '../../../../shared/rules.ts';
import type {
  AfterSalesCase,
  AttributeDefinition,
  Brand,
  BrandRange,
  BoutiqueSalesChannel,
  Category,
  ChannelType,
  Customer,
  DeliveryZone,
  Exploitant,
  Order,
  OrderFrequency,
  PaymentMethod,
  Product,
  ProductReview,
  SalesChannel,
  SeasonalTag,
  StaffRole,
  SubscriptionPlan,
} from '../../../../shared/types.ts';
import {
  getSubscriptionPlanCatalog,
  VALID_SUBSCRIPTION_PLANS,
  SUBSCRIPTION_PLAN_CATALOG,
  VALID_SUBSCRIPTION_STATUSES,
} from '../../../../shared/types.ts';
import { STORE_IMAGES } from '../../../../shared/catalog.seed.ts';
import {
  checkLoginRateLimit,
  clearStaffSessionCookies,
  clearLoginFailures,
  createClientAuthGuard,
  createSlidingWindowRateLimiter,
  createStaffAuthGuard,
  explicitCors,
  hashPassword,
  maskEmail,
  maskPhone,
  maskReference,
  parseCookies,
  recordLoginFailure,
  requirePermissions,
  requireSuperadmin,
  safeDownloadFileName,
  sanitizeSafeImageUrl,
  sanitizeText,
  securityHeaders,
  sessionCookieOptions,
  signSessionToken,
  validatePasswordStrength,
  verifyPassword,
  verifySessionToken,
  type AuthenticatedRequest,
  type ClientAuthenticatedRequest,
} from '../security/security.ts';
import { IdempotencyStore } from '../../modules/legacy/idempotency-store.ts';
import { sendPushToUser } from '../../modules/messaging/push.service.ts';
import { reviewPhotoStore } from '../../infrastructure/storage/review-photo.store.ts';

// ============================================================================
// Idempotence helper (TECH-PRODUCT — Idempotency-Key)
// ============================================================================
const idempotencyStore = new IdempotencyStore();

function getIdempotencyKey(req: express.Request): string | null {
  const key = req.headers['idempotency-key'];
  if (typeof key === 'string' && key.trim().length > 0) {
    return key.trim().slice(0, 128);
  }
  return null;
}

function checkIdempotency(req: express.Request, res: express.Response, next: express.NextFunction): void {
  const key = getIdempotencyKey(req);
  if (!key) {
    next();
    return;
  }
  const actorId = (req as AuthenticatedRequest).staffUser?.id;
  // Idempotency is only used after staff authentication. Do not let a key be
  // replayed across users, routes, HTTP verbs, or a different request body.
  if (!actorId) {
    next();
    return;
  }
  const request = {
    actorId,
    method: req.method,
    path: req.originalUrl.split('?')[0]!,
    key,
    body: req.body,
  };
  const cached = idempotencyStore.lookup(request);
  if (cached.kind === 'replay') {
    res.status(cached.status).json(cached.body);
    return;
  }
  if (cached.kind === 'conflict') {
    res.status(409).json({ error: 'Cette clé d’idempotence est déjà associée à une autre requête.' });
    return;
  }

  let responseBody: unknown;
  const sendJson = res.json.bind(res);
  res.json = ((body: unknown) => {
    responseBody = body;
    return sendJson(body);
  }) as typeof res.json;
  res.on('finish', () => {
    if (res.statusCode >= 200 && res.statusCode < 300) {
      idempotencyStore.record(request, res.statusCode, responseBody ?? {});
    }
  });
  next();
}
import { dbStore } from '../../infrastructure/persistence/techboutique.store.ts';

function setClientSessionCookies(res: express.Response, clientId: string, sessionId: string) {
  const token = signSessionToken({ userId: clientId, role: 'CLIENT', sessionId }, 7 * 24 * 3600);
  const csrfToken = crypto.randomBytes(24).toString('hex');
  const secure = process.env.NODE_ENV === 'production';

  res.cookie('tb_client_session', token, {
    httpOnly: true,
    sameSite: 'lax',
    secure,
    path: '/',
    maxAge: 7 * 24 * 3600 * 1000,
  });
  res.cookie('tb_csrf', csrfToken, {
    httpOnly: false,
    sameSite: 'lax',
    secure,
    path: '/',
    maxAge: 7 * 24 * 3600 * 1000,
  });
  return { token, csrfToken };
}

function resolveOptionalClientId(req: express.Request): { customerId?: string; clientId?: string } {
  const authHeader = req.headers.authorization;
  const cookies = parseCookies(req.headers.cookie);
  const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : cookies.tb_client_session;
  if (!token) return {};
  const payload = verifySessionToken(token);
  if (!payload || payload.role !== 'CLIENT') return {};
  const account = dbStore.resolveClientSession(payload.userId, payload.sessionId);
  if (!account) return {};
  return { customerId: account.customerId, clientId: account.id };
}

export function createApiRouter() {
  const router = express.Router();
  const staffAuthGuard = createStaffAuthGuard(
    (id) => dbStore.getPublicUserById(id),
    (userId, sessionId) => dbStore.resolveStaffSessionDurably(userId, sessionId),
  );
  const clientAuthGuard = createClientAuthGuard((id, sid) => dbStore.resolveClientSession(id, sid));
  const optionalStaffAuthGuard: express.RequestHandler = (req, res, next) => {
    const authHeader = req.headers.authorization;
    const cookies = parseCookies(req.headers.cookie);
    if (!authHeader?.startsWith('Bearer ') && !cookies.tb_session) {
      next();
      return;
    }
    void staffAuthGuard(req as AuthenticatedRequest, res, next);
  };
  const optionalClientAuthGuard: express.RequestHandler = (req, res, next) => {
    const authHeader = req.headers.authorization;
    const cookies = parseCookies(req.headers.cookie);
    if (!authHeader?.startsWith('Bearer ') && !cookies.tb_client_session) {
      next();
      return;
    }
    void clientAuthGuard(req as ClientAuthenticatedRequest, res, next);
  };
  const trackingGuard = (req: Parameters<typeof clientAuthGuard>[0], res: Parameters<typeof clientAuthGuard>[1], next: Parameters<typeof clientAuthGuard>[2]) => {
    if (process.env.TB_PROTECT_TRACKING === 'false') return next();
    return clientAuthGuard(req, res, next);
  };
  const publicWriteLimiter = createSlidingWindowRateLimiter('public-write', 40, 60_000);
  const authWriteLimiter = createSlidingWindowRateLimiter('auth-write', 25, 60_000);

  router.use(securityHeaders);
  router.use(explicitCors);
  router.use(express.json({ limit: '2mb' }));

  // =========================================================================
  // PUBLIC ROUTES (health, snapshot, catalog, stores, Q&A, promo, checkout)
  // =========================================================================

  router.get('/health', (_req, res) => {
    const snap = dbStore.getPublicSnapshot();
    res.json({
      ok: true,
      service: 'techboutique-sync-api',
      version: snap.version,
      stores: snap.stores.length,
      categories: snap.categories.length,
      products: snap.products.length,
      variants: snap.variants.length,
      databaseMode: dbStore.databaseMode,
    });
  });

  router.get('/public/snapshot', (_req, res) => {
    res.json(dbStore.getPublicSnapshot());
  });

  router.get('/public/catalog', (req, res) => {
    const snap = dbStore.getPublicSnapshot();
    const validSorts = ['relevance', 'newest', 'price_asc', 'price_desc', 'best_selling', 'top_rated'] as const;
    const sortParam = typeof req.query.sort === 'string' && validSorts.includes(req.query.sort as (typeof validSorts)[number])
      ? (req.query.sort as (typeof validSorts)[number])
      : 'relevance';

    const seasonalParam =
      req.query.seasonal === 'rentree' ||
      req.query.seasonal === 'fetes' ||
      req.query.seasonal === 'soldes' ||
      req.query.seasonal === 'local'
        ? (req.query.seasonal as SeasonalTag)
        : undefined;

    const queryText = typeof req.query.q === 'string' ? req.query.q : undefined;

    const result = searchCatalog(snap, {
      query: queryText,
      categorySlug: typeof req.query.category === 'string' ? req.query.category : undefined,
      storeSlug: typeof req.query.store === 'string' ? req.query.store : undefined,
      city: typeof req.query.city === 'string' ? req.query.city : undefined,
      fastDeliveryOnly: req.query.fastDelivery === 'true',
      seasonalTag: seasonalParam,
      brand: typeof req.query.brand === 'string' ? req.query.brand : undefined,
      minPrice: req.query.minPrice ? Number(req.query.minPrice) : undefined,
      maxPrice: req.query.maxPrice ? Number(req.query.maxPrice) : undefined,
      inStockOnly: req.query.inStock === 'true',
      promoOnly: req.query.promo === 'true',
      newOnly: req.query.newOnly === 'true',
      minRating: req.query.minRating ? Number(req.query.minRating) : undefined,
      color: typeof req.query.color === 'string' ? req.query.color : undefined,
      size: typeof req.query.size === 'string' ? req.query.size : undefined,
      storage: typeof req.query.storage === 'string' ? req.query.storage : undefined,
      ram: typeof req.query.ram === 'string' ? req.query.ram : undefined,
      productType:
        req.query.type === 'physical' || req.query.type === 'digital' || req.query.type === 'service'
          ? req.query.type
          : undefined,
      sort: sortParam,
      page: req.query.page ? Number(req.query.page) : 1,
      pageSize: req.query.pageSize ? Number(req.query.pageSize) : 12,
      hideOutOfStock: snap.settings.hideOutOfStock,
    });
    if (queryText?.trim()) {
      dbStore.trackSearchEvent(queryText, result.total);
    }
    res.json(result);
  });

  router.get('/public/offers/:productId', (req, res) => {
    const offers = dbStore.offers.filter((o) => o.productId === req.params.productId);
    res.json({ offers });
  });

  router.post('/public/cart/reserve', (req, res) => {
    const body = req.body ?? {};
    const items = Array.isArray(body.items) ? body.items : [];
    const result = dbStore.reserveCartStock(String(body.cartSessionKey || ''), items);
    if (!result.ok) {
      res.status(409).json({ error: result.error });
      return;
    }
    res.json(result);
  });

  router.post('/public/analytics/search', (req, res) => {
    const query = String(req.body?.query ?? '').trim();
    const resultsCount = Number(req.body?.resultsCount ?? 0);
    if (query) {
      dbStore.trackSearchEvent(query, resultsCount);
    }
    res.json({ ok: true });
  });

  router.post('/public/reports', publicWriteLimiter, (req, res) => {
    const body = req.body ?? {};
    const targetType = body.targetType === 'review' || body.targetType === 'store' ? body.targetType : 'product';
    const targetId = sanitizeText(body.targetId, 80);
    const reason = sanitizeText(body.reason, 200);
    const details = sanitizeText(body.details, 1000);
    if (!targetId || !reason) {
      res.status(400).json({ error: 'Cible et motif du signalement obligatoires.' });
      return;
    }
    const report = dbStore.submitContentReport({
      targetType,
      targetId,
      reason,
      details,
      reporterContact: body.reporterContact ? sanitizeText(body.reporterContact, 120) : undefined,
    });
    res.status(201).json({ report });
  });

  // =========================================================================
  // B2B RFQ & NEGOTIATION ROUTES (Compte client obligatoire)
  // =========================================================================

  router.get('/public/b2b/quotes', clientAuthGuard, (req: ClientAuthenticatedRequest, res) => {
    const account = req.clientAccount!;
    const rfqs = dbStore.b2bRfqs
      .filter((r) => r.clientId === account.id || (account.customerId && r.customerId === account.customerId))
      .map((r) => ({ ...r, isOwner: true }));
    res.json({ rfqs });
  });

  router.post('/public/b2b/quotes', publicWriteLimiter, clientAuthGuard, (req: ClientAuthenticatedRequest, res) => {
    const account = req.clientAccount!;
    const body = req.body ?? {};
    const result = dbStore.submitB2BRfq({
      clientId: account.id,
      customerId: account.customerId,
      companyOrName: sanitizeText(body.companyOrName || account.name, 160),
      contact: sanitizeText(body.contact || account.email || account.phone, 160),
      productId: body.productId ? sanitizeText(body.productId, 80) : undefined,
      categoryName: sanitizeText(body.categoryName || 'Équipement Pro', 100),
      quantity: Number(body.quantity ?? 1),
      specifications: sanitizeText(body.specifications, 2000),
      targetBudget: body.targetBudget ? Number(body.targetBudget) : undefined,
      desiredLeadTimeDays: Number(body.desiredLeadTimeDays ?? 5),
      deliveryLocation: sanitizeText(body.deliveryLocation || 'Antananarivo', 160),
      frequency: (body.frequency as OrderFrequency) || 'ponctuelle',
      nif: body.nif ? sanitizeText(body.nif, 60) : undefined,
      stat: body.stat ? sanitizeText(body.stat, 60) : undefined,
      billingAddress: body.billingAddress ? sanitizeText(body.billingAddress, 240) : undefined,
      paymentTermsPreference: body.paymentTermsPreference
        ? sanitizeText(body.paymentTermsPreference, 120)
        : undefined,
      attachmentName: body.attachmentName ? sanitizeText(body.attachmentName, 160) : undefined,
    });
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.status(201).json({ rfq: result.rfq });
  });

  router.post('/public/b2b/quotes/:id/messages', publicWriteLimiter, clientAuthGuard, (req: ClientAuthenticatedRequest, res) => {
    const account = req.clientAccount!;
    const existingRfq = dbStore.b2bRfqs.find((r) => r.id === req.params.id);
    if (!existingRfq) {
      res.status(404).json({ error: 'Demande de devis B2B introuvable.' });
      return;
    }
    const isOwner =
      existingRfq.clientId === account.id ||
      (account.customerId && existingRfq.customerId === account.customerId);
    if (!isOwner) {
      res.status(403).json({ error: 'Accès refusé : vous n’êtes pas le propriétaire de ce devis.' });
      return;
    }
    const body = req.body ?? {};
    const result = dbStore.addB2BMessage(String(req.params.id), {
      senderRole: 'buyer',
      senderName: sanitizeText(body.senderName || account.name || existingRfq.companyOrName, 120),
      body: sanitizeText(body.body, 2000),
    });
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.status(201).json({ rfq: result.rfq });
  });

  router.post('/public/b2b/quotes/:id/cancel', publicWriteLimiter, clientAuthGuard, (req: ClientAuthenticatedRequest, res) => {
    const account = req.clientAccount!;
    const result = dbStore.cancelB2BRfq(String(req.params.id), account.id, account.customerId);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ rfq: result.rfq });
  });

  router.post('/public/b2b/quotes/:rfqId/accept/:offerId', publicWriteLimiter, clientAuthGuard, (req: ClientAuthenticatedRequest, res) => {
    const account = req.clientAccount!;
    const existingRfq = dbStore.b2bRfqs.find((r) => r.id === req.params.rfqId);
    if (!existingRfq) {
      res.status(404).json({ error: 'Demande de devis introuvable.' });
      return;
    }
    const isOwner =
      existingRfq.clientId === account.id ||
      (account.customerId && existingRfq.customerId === account.customerId);
    if (!isOwner) {
      res.status(403).json({ error: 'Accès refusé : vous n’êtes pas le propriétaire de ce devis.' });
      return;
    }
    const body = req.body ?? {};
    const result = dbStore.convertB2BQuoteToOrder({
      rfqId: String(req.params.rfqId),
      offerId: String(req.params.offerId),
      idempotencyKey: sanitizeText(body.idempotencyKey || `b2b-${req.params.rfqId}-${req.params.offerId}`, 120),
      customerId: account.customerId,
      customerName: body.customerName ? sanitizeText(body.customerName, 120) : account.name,
      customerPhone: body.customerPhone ? sanitizeText(body.customerPhone, 60) : account.phone,
      customerEmail: account.email || (body.customerEmail ? sanitizeText(body.customerEmail, 120) : undefined),
    });
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.status(201).json({ order: result.order, rfq: result.rfq });
  });

  router.get('/public/stores', (req, res) => {
    const city = typeof req.query.city === 'string' ? req.query.city.trim().toLowerCase() : '';
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const stores = dbStore.stores.filter((s) => {
      if (s.status !== 'active') return false;
      if (city && !s.city.toLowerCase().includes(city)) return false;
      if (q && !`${s.name} ${s.city} ${s.specialty}`.toLowerCase().includes(q)) return false;
      return true;
    });
    res.json({ stores });
  });

  router.get('/public/stores/:slug', (req, res) => {
    const store = dbStore.stores.find((s) => s.slug === req.params.slug && s.status === 'active');
    if (!store) {
      res.status(404).json({ error: 'Boutique introuvable.' });
      return;
    }
    const storeProducts = dbStore.products.filter(
      (p) => p.storeId === store.id && p.status === 'active' && p.published && p.marketplaceVisible,
    );
    const promoCount = storeProducts.filter((p) => (p.discountPercent ?? 0) > 0).length;
    res.json({ store, productsCount: storeProducts.length, promoCount });
  });

  const toPublicReview = (
    review: ProductReview,
    viewerClientId?: string,
    viewerCustomerId?: string,
  ): ProductReview => {
    const voters = Array.isArray(review.helpfulVoterIds) ? review.helpfulVoterIds : [];
    const { helpfulVoterIds: _omitVoters, ...rest } = review;
    void _omitVoters;
    return {
      ...rest,
      photos: Array.isArray(review.photos) ? review.photos.slice(0, 4) : [],
      helpfulCount: typeof review.helpfulCount === 'number' ? review.helpfulCount : voters.length,
      hasVotedHelpful: viewerClientId ? voters.includes(viewerClientId) : false,
      isOwner: Boolean(viewerCustomerId && review.customerId === viewerCustomerId),
    };
  };

  const recalculateProductRating = (productId: string) => {
    const product = dbStore.products.find((p) => p.id === productId);
    if (!product) return;
    const productReviews = dbStore.reviews.filter((r) => r.productId === productId);
    if (productReviews.length === 0) {
      product.rating = 0;
      product.reviewCount = 0;
      return;
    }
    const avg = productReviews.reduce((s, r) => s + r.rating, 0) / productReviews.length;
    product.rating = Number(avg.toFixed(1));
    product.reviewCount = productReviews.length;
  };

  router.get('/public/review-photos/:filename', (req, res) => {
    const resolved = reviewPhotoStore.resolve(String(req.params.filename ?? ''));
    if (!resolved) {
      res.status(404).json({ error: 'Photo introuvable.' });
      return;
    }
    res.setHeader('Content-Type', resolved.contentType);
    res.setHeader('Content-Length', resolved.size);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', 'inline');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.sendFile(resolved.absolutePath, (err) => {
      if (err && !res.headersSent) {
        res.status(500).json({ error: 'Erreur de lecture de la photo.' });
      }
    });
  });

  router.get('/public/products/:id/community', (req, res) => {
    const product = dbStore.products.find((p) => p.id === req.params.id);
    if (!product) {
      res.status(404).json({ error: 'Produit introuvable.' });
      return;
    }
    const optClient = resolveOptionalClientId(req);
    const rawReviews = dbStore.reviews.filter((r) => r.productId === product.id);
    const reviews = rawReviews.map((r) => toPublicReview(r, optClient.clientId, optClient.customerId));
    const questions = dbStore.questions.filter((q) => q.productId === product.id);
    const hasPurchased = optClient.customerId
      ? dbStore.orders.some(
          (o) =>
            o.customerId === optClient.customerId &&
            o.status !== 'cancelled' &&
            o.status !== 'refunded' &&
            (o.paymentStatus === 'paid' || Boolean(o.cashOnDelivery)) &&
            o.items.some((i) => i.productId === product.id),
        )
      : false;
    const alreadyReviewed = optClient.customerId
      ? rawReviews.some((r) => r.customerId === optClient.customerId)
      : false;
    res.json({ reviews, questions, hasPurchased, alreadyReviewed });
  });

  router.post('/public/products/:id/questions', publicWriteLimiter, (req, res) => {
    const product = dbStore.products.find((p) => p.id === req.params.id);
    if (!product) {
      res.status(404).json({ error: 'Produit introuvable.' });
      return;
    }
    const authorName = sanitizeText(req.body?.authorName, 100);
    const questionText = sanitizeText(req.body?.question, 800);
    if (!authorName || questionText.length < 6) {
      res.status(400).json({ error: 'Nom et question (6 caractères minimum) obligatoires.' });
      return;
    }
    const qa = {
      id: `qa-${crypto.randomUUID().slice(0, 8)}`,
      productId: product.id,
      storeId: product.storeId,
      authorName,
      question: questionText,
      createdAt: new Date().toISOString(),
    };
    dbStore.questions.unshift(qa);
    dbStore.save();
    res.status(201).json({ question: qa });
  });

  router.post('/public/promo/validate', (req, res) => {
    const subtotal = Number(req.body?.subtotal ?? 0);
    const code = String(req.body?.code ?? '');
    const deliveryMethod = (req.body?.deliveryMethod as 'delivery' | 'pickup' | 'click_collect') || 'delivery';
    const deliveryVehicle = req.body?.deliveryVehicle === 'voiture' ? 'voiture' : 'moto';
    const hasPhysicalItems = req.body?.hasPhysicalItems !== false;
    const storeCount = Math.max(1, Number(req.body?.storeCount ?? 1));

    const check = validatePromoCode(code, subtotal);
    const totals = calculateCheckoutTotals({
      subtotal,
      hasPhysicalItems,
      storeCount,
      deliveryMethod,
      deliveryVehicle,
      promoCode: code,
    });
    res.json({ ...check, totals });
  });

  router.get('/public/faq', (req, res) => {
    const categoryFilter = String(req.query.category ?? '').trim().toLowerCase();
    const queryFilter = normalizeSearchText(String(req.query.q ?? ''));
    const filtered = dbStore.faqItems.filter((item) => {
      if (categoryFilter && categoryFilter !== 'all' && item.category.toLowerCase() !== categoryFilter) {
        return false;
      }
      if (queryFilter) {
        const hay = normalizeSearchText(`${item.category} ${item.question} ${item.answer}`);
        return hay.includes(queryFilter);
      }
      return true;
    });
    res.json({ faq: filtered, total: filtered.length });
  });

  router.post('/public/support', publicWriteLimiter, (req, res) => {
    const optClient = resolveOptionalClientId(req);
    const body = req.body ?? {};
    const customerName = sanitizeText(body.customerName, 120);
    const customerContact = sanitizeText(body.customerContact, 120);
    const subject = sanitizeText(body.subject, 200);
    const message = sanitizeText(body.message, 2000);

    if (!customerName || !customerContact || !subject || !message) {
      res.status(400).json({ error: 'Tous les champs du message sont obligatoires.' });
      return;
    }
    const ticket = {
      id: `sav-${crypto.randomUUID().slice(0, 8)}`,
      clientId: optClient.clientId,
      storeId: body.storeId ? sanitizeText(body.storeId, 80) : undefined,
      orderId: body.orderId ? sanitizeText(body.orderId, 80) : undefined,
      customerName,
      customerContact,
      subject,
      message,
      category: (body.category as 'sav' | 'seller_contact' | 'delivery' | 'billing') || 'sav',
      status: 'open' as const,
      replies: [],
      createdAt: new Date().toISOString(),
    };
    dbStore.supportTickets.unshift(ticket);
    dbStore.save();
    res.status(201).json({ ticket });
  });

  router.post('/public/quotes', publicWriteLimiter, clientAuthGuard, (req: ClientAuthenticatedRequest, res) => {
    const account = req.clientAccount!;
    const body = req.body ?? {};
    const companyOrName = sanitizeText(body.companyOrName || account.name, 160);
    const contact = sanitizeText(body.contact || account.email || account.phone, 160);
    const itemsSummary = sanitizeText(body.itemsSummary, 1000);
    if (!companyOrName || !contact || !itemsSummary) {
      res.status(400).json({ error: 'Nom/Entreprise, contact et détail des besoins requis.' });
      return;
    }
    const quote = {
      id: `dev-${crypto.randomUUID().slice(0, 8)}`,
      clientId: account.id,
      storeId: body.storeId ? sanitizeText(body.storeId, 80) : undefined,
      companyOrName,
      contact,
      itemsSummary,
      notes: sanitizeText(body.notes, 1000),
      status: 'submitted' as const,
      createdAt: new Date().toISOString(),
    };
    dbStore.quoteRequests.unshift(quote);
    dbStore.save();
    res.status(201).json({ quote });
  });

  router.post('/public/orders', publicWriteLimiter, clientAuthGuard, (req: ClientAuthenticatedRequest, res) => {
    const body = req.body ?? {};
    const account = req.clientAccount!;
    const customerName = sanitizeText(body.customerName || account.name, 140);
    const contactEmail = sanitizeText(body.customerEmail || account.email, 160);
    const contactPhone = sanitizeText(body.customerPhone || account.phone, 50);
    if (!contactEmail && !contactPhone) {
      res.status(400).json({ error: 'Un e-mail ou un téléphone de contact est requis.' });
      return;
    }
    const orderDeliveryMethod = body.deliveryMethod || 'delivery';
    if (orderDeliveryMethod === 'delivery' && !sanitizeText(body.deliveryAddress, 300)) {
      res.status(400).json({ error: 'Adresse de livraison requise pour la livraison à domicile.' });
      return;
    }
    const idempotencyKey = sanitizeText(body.idempotencyKey || crypto.randomUUID(), 120);
    const result = dbStore.createOrder({
      idempotencyKey,
      cartSessionKey: body.cartSessionKey ? sanitizeText(body.cartSessionKey, 120) : undefined,
      // Strictly ignore body.customerId to prevent IDOR / account attachment spoofing
      customerId: account.customerId,
      customerName,
      customerPhone: contactPhone,
      customerEmail: contactEmail || undefined,
      deliveryMethod: body.deliveryMethod || 'delivery',
      deliveryVehicle:
        body.deliveryVehicle === 'voiture'
          ? 'voiture'
          : body.deliveryVehicle === 'moto'
            ? 'moto'
            : undefined,
      deliveryAddress: sanitizeText(body.deliveryAddress, 300),
      billingAddress: body.billingAddress ? sanitizeText(body.billingAddress, 300) : undefined,
      pickupStoreId: body.pickupStoreId ? sanitizeText(body.pickupStoreId, 80) : undefined,
      promoCode: body.promoCode ? sanitizeText(body.promoCode, 40) : undefined,
      cashOnDelivery: Boolean(body.cashOnDelivery),
      notificationChannels:
        body.notificationChannels && typeof body.notificationChannels === 'object'
          ? {
              email: Boolean(body.notificationChannels.email),
              sms: Boolean(body.notificationChannels.sms),
              whatsapp: Boolean(body.notificationChannels.whatsapp),
            }
          : undefined,
      source: 'marketplace',
      items: Array.isArray(body.items) ? body.items : [],
    });
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.status(result.deduplicated ? 200 : 201).json(result);
  });

  router.get('/public/payment-destinations', (req, res) => {
    const rawIds = typeof req.query.storeIds === 'string' ? req.query.storeIds : '';
    const storeIds = rawIds
      .split(',')
      .map((s) => sanitizeText(s, 80))
      .filter(Boolean);
    res.json({ destinations: dbStore.listPublicPaymentDestinations(storeIds) });
  });

  router.post('/public/payments/mobile-money', publicWriteLimiter, clientAuthGuard, (req: ClientAuthenticatedRequest, res) => {
    const body = req.body ?? {};
    const account = req.clientAccount!;
    const orderId = sanitizeText(body.orderId, 80);
    if (!orderId) {
      res.status(400).json({ error: 'Identifiant de commande requis.' });
      return;
    }
    const order = dbStore.orders.find((o) => o.id === orderId);
    if (!order) {
      res.status(404).json({ error: 'Commande introuvable.' });
      return;
    }
    if (order.customerId !== account.customerId) {
      res.status(403).json({ error: 'Cette commande ne correspond pas à votre compte.' });
      return;
    }
    if (order.status === 'cancelled' || order.status === 'refunded') {
      res.status(400).json({ error: 'Impossible de soumettre un paiement pour une commande annulée ou remboursée.' });
      return;
    }
    if (order.paymentStatus === 'paid') {
      res.status(400).json({ error: 'Cette commande est déjà intégralement payée.' });
      return;
    }

    const rawOperator = String(body.operator ?? body.method ?? 'MVOLA').toUpperCase();
    if (!['MVOLA', 'ORANGE_MONEY', 'AIRTEL_MONEY'].includes(rawOperator)) {
      res.status(400).json({ error: 'Opérateur Mobile Money invalide (MVola, Orange Money ou Airtel Money).' });
      return;
    }
    const beneficiaryPhone = sanitizeText(body.beneficiaryPhone, 40);
    const beneficiaryName = sanitizeText(body.beneficiaryName, 120) || undefined;
    const payerName = sanitizeText(body.payerName, 120);
    const simRegisteredName = sanitizeText(body.simRegisteredName, 120);
    const payerPhone = sanitizeText(body.payerPhone, 30) || undefined;
    const reference = sanitizeText(body.reference, 80);
    const smsProof = sanitizeText(body.smsProof, 500) || undefined;

    if (!beneficiaryPhone) {
      res.status(400).json({ error: 'Le numéro Mobile Money du bénéficiaire est requis.' });
      return;
    }
    if (!payerName) {
      res.status(400).json({ error: 'Le nom de l’envoyeur est requis.' });
      return;
    }
    if (!simRegisteredName) {
      res.status(400).json({ error: 'Le nom inscrit sur la puce Mobile Money est requis.' });
      return;
    }
    if (!reference) {
      res.status(400).json({ error: 'La référence d’envoi (SMS opérateur) est requise.' });
      return;
    }

    // Derive payable amount from the server-side order total (never trust arbitrary client amounts)
    const isPartial = body.paymentMode === 'partial';
    const expectedAmount = isPartial ? Math.round(order.totalAmount * 0.5) : Math.round(order.totalAmount);
    const idempotencyKey = sanitizeText(body.idempotencyKey || `mm-${order.id}-${reference}`, 120);

    const allocations = order.storeAllocations.length > 0
      ? order.storeAllocations
      : [{ storeId: order.boutiqueId ?? dbStore.stores[0]?.id ?? 'store-technova', storeName: '', subtotal: expectedAmount, status: order.status, itemsCount: 1 }];
    const allocTotal = allocations.reduce((sum, a) => sum + Math.max(0, a.subtotal), 0) || expectedAmount;

    const createdRequests = [];
    let deduplicated = false;
    let remainingAmount = expectedAmount;

    for (let i = 0; i < allocations.length; i++) {
      const alloc = allocations[i];
      const shareAmount = i === allocations.length - 1
        ? Math.max(1, remainingAmount)
        : Math.max(1, Math.round((expectedAmount * Math.max(0, alloc.subtotal)) / allocTotal));
      remainingAmount -= shareAmount;

      const reqRes = dbStore.createPaymentRequest({
        storeId: alloc.storeId,
        orderId: order.id,
        orderNumber: order.orderNumber,
        customerId: order.customerId,
        amount: shareAmount,
        method: rawOperator as 'MVOLA' | 'ORANGE_MONEY' | 'AIRTEL_MONEY',
        reference,
        smsProof,
        beneficiaryPhone,
        beneficiaryName,
        payerPhone,
        payerName,
        simRegisteredName,
        idempotencyKey,
        submittedById: account.id,
      });
      if (!reqRes.ok) {
        res.status(400).json({ error: reqRes.error });
        return;
      }
      if (reqRes.deduplicated) deduplicated = true;
      createdRequests.push(reqRes.payment);
    }

    res.status(deduplicated ? 200 : 201).json({
      ok: true,
      pendingVerification: true,
      deduplicated,
      order,
      paymentRequest: createdRequests[0],
      paymentRequests: createdRequests,
    });
  });

  router.post('/public/payments', publicWriteLimiter, clientAuthGuard, (req: ClientAuthenticatedRequest, res) => {
    const body = req.body ?? {};
    const account = req.clientAccount!;
    const orderId = sanitizeText(body.orderId, 80);
    if (!orderId) {
      res.status(400).json({ error: 'Identifiant de commande requis.' });
      return;
    }
    const order = dbStore.orders.find((o) => o.id === orderId);
    if (!order) {
      res.status(404).json({ error: 'Commande introuvable.' });
      return;
    }
    if (order.customerId !== account.customerId) {
      res.status(403).json({ error: 'Cette commande ne correspond pas à votre compte.' });
      return;
    }
    const method = (body.method as PaymentMethod) || 'mobile_money';
    const isManualMobileMoney =
      method === 'mobile_money' &&
      Boolean(body.manualVerification || body.simRegisteredName || body.beneficiaryPhone || body.smsProof);

    if (isManualMobileMoney) {
      if (order.status === 'cancelled' || order.status === 'refunded') {
        res.status(400).json({ error: 'Impossible de soumettre un paiement pour une commande annulée ou remboursée.' });
        return;
      }
      if (order.paymentStatus === 'paid') {
        res.status(400).json({ error: 'Cette commande est déjà intégralement payée.' });
        return;
      }
      const rawOperator = String(body.operator ?? 'MVOLA').toUpperCase();
      const opMethod: 'MVOLA' | 'ORANGE_MONEY' | 'AIRTEL_MONEY' =
        rawOperator === 'ORANGE_MONEY' || rawOperator === 'AIRTEL_MONEY' ? rawOperator : 'MVOLA';
      const reference = sanitizeText(body.reference, 80);
      const payerName = sanitizeText(body.payerName, 120);
      const simRegisteredName = sanitizeText(body.simRegisteredName || payerName, 120);
      const beneficiaryPhone = sanitizeText(body.beneficiaryPhone, 40) || undefined;
      const expectedAmount = body.paymentMode === 'partial'
        ? Math.round(order.totalAmount * 0.5)
        : Math.round(order.totalAmount);
      const storeId = order.storeAllocations[0]?.storeId ?? order.boutiqueId ?? dbStore.stores[0]?.id ?? '';
      const reqRes = dbStore.createPaymentRequest({
        storeId,
        orderId: order.id,
        orderNumber: order.orderNumber,
        customerId: order.customerId,
        amount: Math.max(1, expectedAmount),
        method: opMethod,
        reference,
        smsProof: body.smsProof ? sanitizeText(body.smsProof, 500) : undefined,
        beneficiaryPhone,
        beneficiaryName: body.beneficiaryName ? sanitizeText(body.beneficiaryName, 120) : undefined,
        payerPhone: body.payerPhone ? sanitizeText(body.payerPhone, 30) : undefined,
        payerName: payerName || undefined,
        simRegisteredName: simRegisteredName || undefined,
        idempotencyKey: sanitizeText(body.idempotencyKey || crypto.randomUUID(), 120),
        submittedById: account.id,
      });
      if (!reqRes.ok) {
        res.status(400).json({ error: reqRes.error });
        return;
      }
      res.status(reqRes.deduplicated ? 200 : 201).json({
        ok: true,
        pendingVerification: true,
        deduplicated: Boolean(reqRes.deduplicated),
        order,
        paymentRequest: reqRes.payment,
      });
      return;
    }

    const result = dbStore.confirmPayment({
      orderId,
      idempotencyKey: sanitizeText(body.idempotencyKey || crypto.randomUUID(), 120),
      method,
      amount: Number(body.amount ?? 0),
      reference: body.reference ? sanitizeText(body.reference, 120) : undefined,
    });
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.status(result.deduplicated ? 200 : 201).json(result);
  });

  router.get('/public/orders/lookup/:orderNumber', trackingGuard, (req, res) => {
    const order = dbStore.orders.find((o) => o.orderNumber === req.params.orderNumber);
    if (!order) {
      res.status(404).json({ error: 'Commande introuvable.' });
      return;
    }
    const optClient = resolveOptionalClientId(req);
    const isOwner = Boolean(
      optClient.customerId &&
        order.customerId !== 'cust-guest' &&
        order.customerId === optClient.customerId,
    );
    const rawPayments = dbStore.payments.filter((p) => p.orderId === order.id);

    if (isOwner) {
      res.json({ order, payments: rawPayments });
      return;
    }

    const sanitizedOrder = {
      ...order,
      customerPhone: maskPhone(order.customerPhone),
      customerEmail: maskEmail(order.customerEmail),
      billingAddress: undefined,
      deliveryAddress: order.deliveryMethod === 'delivery' ? 'Adresse masquée (confidentialité)' : order.deliveryAddress,
    };
    const sanitizedPayments = rawPayments.map((p) => ({
      ...p,
      reference: maskReference(p.reference),
    }));
    res.json({ order: sanitizedOrder, payments: sanitizedPayments });
  });

  router.get('/public/orders/:orderNumber/tracking', trackingGuard, (req, res) => {
    const result = dbStore.getOrderTrackingLocation(String(req.params.orderNumber ?? ''));
    if (!result.ok) {
      res.status(404).json({ error: result.error });
      return;
    }
    const optClient = resolveOptionalClientId(req);
    const order = dbStore.orders.find((o) => o.id === result.orderId);
    const isOwner = Boolean(optClient.customerId && order && order.customerId === optClient.customerId);
    if (!isOwner && result.tracking) {
      res.json({
        ...result,
        tracking: {
          ...result.tracking,
          courierPhone: maskPhone(result.tracking.courierPhone),
          destination: {
            ...result.tracking.destination,
            label: 'Zone de livraison confidentielle',
          },
        },
      });
      return;
    }
    res.json(result);
  });

  // =========================================================================
  // CLIENT AUTHENTICATION (Email or Phone, Rate Limiting, Revocable Sessions)
  // =========================================================================

  router.post('/client/auth/register', authWriteLimiter, (req, res) => {
    const body = req.body ?? {};
    const result = dbStore.registerClient({
      name: sanitizeText(body.name, 120),
      email: body.email ? sanitizeText(body.email, 160) : undefined,
      phone: body.phone ? sanitizeText(body.phone, 50) : undefined,
      password: String(body.password ?? ''),
      storeId: body.storeId ? sanitizeText(body.storeId, 80) : undefined,
      deviceLabel: sanitizeText(req.headers['user-agent'] || 'Navigateur Web', 64),
      ipAddress: req.ip || '127.0.0.1',
    });
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    const { token, csrfToken } = setClientSessionCookies(res, result.account.id, result.session.id);
    res.status(201).json({ account: result.account, session: result.session, token, csrfToken });
  });

  router.post('/client/auth/login', (req, res) => {
    const identifier = sanitizeText(req.body?.identifier ?? req.body?.email ?? '', 160);
    const password = String(req.body?.password ?? '');
    if (!identifier || !password) {
      res.status(400).json({ error: 'Email ou numéro de téléphone et mot de passe requis.' });
      return;
    }

    const rateKey = `cli:${identifier.toLowerCase()}:${req.ip || 'local'}`;
    const limitCheck = checkLoginRateLimit(rateKey);
    if (!limitCheck.allowed) {
      res.status(429).json({
        error: `Trop de tentatives échouées. Réessayez dans ${limitCheck.retryAfterSec} seconde(s).`,
        retryAfterSec: limitCheck.retryAfterSec,
      });
      return;
    }

    const result = dbStore.loginClient({
      identifier,
      password,
      deviceLabel: sanitizeText(req.headers['user-agent'] || 'Navigateur Web', 64),
      ipAddress: req.ip || '127.0.0.1',
    });
    if (!result.ok) {
      const failState = recordLoginFailure(rateKey);
      res.status(failState.blocked ? 429 : 401).json({
        error: failState.blocked
          ? 'Compte temporairement verrouillé suite à plusieurs tentatives incorrectes.'
          : `${result.error} (${failState.remaining} essai(s) restant(s))`,
      });
      return;
    }

    clearLoginFailures(rateKey);
    const { token, csrfToken } = setClientSessionCookies(res, result.account.id, result.session.id);
    res.json({ account: result.account, session: result.session, token, csrfToken });
  });

  router.post('/client/auth/demo-signin', (req, res) => {
    if (process.env.ALLOW_DEMO_AUTH !== 'true' || process.env.NODE_ENV === 'production') {
      res.status(403).json({ error: 'Connexion sans mot de passe désactivée par politique de sécurité.' });
      return;
    }
    const email = sanitizeText(req.body?.email ?? '', 160).toLowerCase();
    const account = dbStore.clientAccounts.find((c) => c.email.toLowerCase() === email);
    if (!account) {
      res.status(404).json({ error: 'Compte client introuvable.' });
      return;
    }
    const session = {
      id: `csess-${crypto.randomUUID().slice(0, 8)}`,
      clientId: account.id,
      deviceLabel: 'Session Autorisée',
      ipAddress: req.ip || '127.0.0.1',
      createdAt: new Date().toISOString(),
      lastSeenAt: new Date().toISOString(),
      revokedAt: null,
    };
    dbStore.clientSessions.unshift(session);
    dbStore.save();
    const { token, csrfToken } = setClientSessionCookies(res, account.id, session.id);
    res.json({ account: sanitizeClientAccount(account), session, token, csrfToken });
  });

  router.post('/client/auth/forgot-password', authWriteLimiter, (req, res) => {
    const identifier = sanitizeText(req.body?.identifier ?? '', 160).toLowerCase();
    if (!identifier) {
      res.status(400).json({ error: 'Email ou téléphone requis.' });
      return;
    }
    const account = dbStore.clientAccounts.find(
      (c) => c.email.toLowerCase() === identifier || c.phone.replace(/\s+/g, '') === identifier.replace(/\s+/g, ''),
    );
    if (account) {
      const code = String(crypto.randomInt(100000, 1000000));
      dbStore.verificationChallenges.set(`reset:${identifier}`, {
        code,
        target: account.id,
        type: 'reset',
        expiresAt: Date.now() + 15 * 60 * 1000,
        attempts: 0,
      });
    }
    res.json({
      ok: true,
      message: 'Si un compte correspond à cet identifiant, un code sécurisé à usage unique vient d’être préparé.',
    });
  });

  router.post('/client/auth/reset-password', (req, res) => {
    const identifier = sanitizeText(req.body?.identifier ?? '', 160).toLowerCase();
    const code = sanitizeText(req.body?.code ?? '', 16);
    const newPassword = String(req.body?.newPassword ?? '');
    const strength = validatePasswordStrength(newPassword);
    if (!strength.ok) {
      res.status(400).json({ error: strength.error });
      return;
    }
    const challengeKey = `reset:${identifier}`;
    const challenge = dbStore.verificationChallenges.get(challengeKey);
    if (!challenge || challenge.expiresAt < Date.now()) {
      res.status(400).json({ error: 'Code de réinitialisation invalide ou expiré.' });
      return;
    }
    if (challenge.code !== code) {
      challenge.attempts += 1;
      if (challenge.attempts >= 5) {
        dbStore.verificationChallenges.delete(challengeKey);
        res.status(429).json({ error: 'Trop de codes erronés. Demandez un nouveau code.' });
        return;
      }
      res.status(400).json({ error: 'Code de réinitialisation invalide ou expiré.' });
      return;
    }
    const account = dbStore.clientAccounts.find((c) => c.id === challenge.target);
    if (!account) {
      res.status(404).json({ error: 'Compte introuvable.' });
      return;
    }
    account.passwordHash = hashPassword(newPassword);
    const now = new Date().toISOString();
    for (const s of dbStore.clientSessions) {
      if (s.clientId === account.id && !s.revokedAt) s.revokedAt = now;
    }
    dbStore.verificationChallenges.delete(challengeKey);
    dbStore.save();
    res.json({ ok: true, message: 'Mot de passe mis à jour et sessions précédentes révoquées.' });
  });

  router.post('/client/auth/change-password', clientAuthGuard, (req: ClientAuthenticatedRequest, res) => {
    const result = dbStore.changeClientPassword(
      req.clientAccount!.id,
      String(req.body?.currentPassword ?? ''),
      String(req.body?.newPassword ?? ''),
      req.clientSessionId,
    );
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ ok: true, message: 'Mot de passe modifié. Vos autres appareils ont été déconnectés.' });
  });

  router.post('/client/auth/logout', (req, res) => {
    const cookies = parseCookies(req.headers.cookie);
    const token = req.headers.authorization?.startsWith('Bearer ')
      ? req.headers.authorization.slice(7).trim()
      : cookies.tb_client_session;
    if (token) {
      const payload = verifySessionToken(token);
      if (payload?.sessionId) {
        const sess = dbStore.clientSessions.find((s) => s.id === payload.sessionId);
        if (sess) {
          sess.revokedAt = new Date().toISOString();
          dbStore.save();
        }
      }
    }
    res.clearCookie('tb_client_session', { path: '/' });
    res.json({ ok: true });
  });

  router.get('/client/auth/me', optionalClientAuthGuard, (req: ClientAuthenticatedRequest, res) => {
    const account = req.clientAccount;
    if (!account) {
      res.json({ account: null, customer: null });
      return;
    }
    const customer = dbStore.customers.find((c) => c.id === account.customerId);
    res.json({ account, customer: customer ? sanitizeCustomer(customer) : null });
  });

  // =========================================================================
  // CLIENT PORTAL ROUTES (Authenticated)
  // =========================================================================

  router.put('/client/profile', clientAuthGuard, (req: ClientAuthenticatedRequest, res) => {
    const account = dbStore.clientAccounts.find((c) => c.id === req.clientAccount!.id);
    if (!account) {
      res.status(404).json({ error: 'Compte introuvable.' });
      return;
    }
    const body = req.body ?? {};
    if (typeof body.name === 'string' && body.name.trim()) {
      account.name = sanitizeText(body.name, 120);
    }
    if (typeof body.phone === 'string') {
      const nextPhone = sanitizeText(body.phone, 50);
      if (nextPhone !== account.phone) account.phoneVerified = false;
      account.phone = nextPhone;
    }
    if (typeof body.email === 'string' && body.email.trim()) {
      const nextEmail = sanitizeText(body.email, 160).toLowerCase();
      if (nextEmail !== account.email.toLowerCase()) {
        if (dbStore.clientAccounts.some((c) => c.id !== account.id && c.email.toLowerCase() === nextEmail)) {
          res.status(400).json({ error: 'Cet email est déjà utilisé par un autre compte.' });
          return;
        }
        account.email = nextEmail;
        account.emailVerified = false;
      }
    }
    if (body.preferences && typeof body.preferences === 'object') {
      const p = body.preferences as Record<string, unknown>;
      account.preferences = {
        emailPromos: typeof p.emailPromos === 'boolean' ? p.emailPromos : account.preferences.emailPromos,
        smsOrders: typeof p.smsOrders === 'boolean' ? p.smsOrders : account.preferences.smsOrders,
        digitalReleases:
          typeof p.digitalReleases === 'boolean' ? p.digitalReleases : account.preferences.digitalReleases,
        newsletter: typeof p.newsletter === 'boolean' ? p.newsletter : account.preferences.newsletter,
      };
    }
    const cust = dbStore.customers.find((c) => c.id === account.customerId);
    if (cust) {
      cust.name = account.name;
      cust.email = account.email;
      cust.phone = account.phone;
    }
    dbStore.save();
    res.json({ account: sanitizeClientAccount(account), customer: cust ? sanitizeCustomer(cust) : null });
  });

  router.post('/client/verify/request', authWriteLimiter, clientAuthGuard, (req: ClientAuthenticatedRequest, res) => {
    const type = req.body?.type === 'phone' ? 'phone' : 'email';
    const account = dbStore.clientAccounts.find((c) => c.id === req.clientAccount!.id)!;
    const code = String(crypto.randomInt(100000, 1000000));
    dbStore.verificationChallenges.set(`verify:${account.id}:${type}`, {
      code,
      target: account.id,
      type,
      expiresAt: Date.now() + 10 * 60 * 1000,
      attempts: 0,
    });
    res.json({
      ok: true,
      type,
      message: `Code de vérification envoyé via ${type === 'email' ? 'votre adresse email' : 'SMS'}. Consultez votre boîte de réception.`,
    });
  });

  router.post('/client/verify/confirm', clientAuthGuard, (req: ClientAuthenticatedRequest, res) => {
    const type = req.body?.type === 'phone' ? 'phone' : 'email';
    const code = sanitizeText(req.body?.code ?? '', 16);
    const account = dbStore.clientAccounts.find((c) => c.id === req.clientAccount!.id)!;
    const key = `verify:${account.id}:${type}`;
    const challenge = dbStore.verificationChallenges.get(key);
    if (!challenge || challenge.expiresAt < Date.now()) {
      res.status(400).json({ error: 'Code de vérification invalide ou expiré.' });
      return;
    }
    if (challenge.code !== code) {
      challenge.attempts += 1;
      if (challenge.attempts >= 5) {
        dbStore.verificationChallenges.delete(key);
        res.status(429).json({ error: 'Trop de codes erronés. Demandez un nouveau code.' });
        return;
      }
      res.status(400).json({ error: 'Code de vérification invalide ou expiré.' });
      return;
    }
    if (type === 'email') account.emailVerified = true;
    else account.phoneVerified = true;
    dbStore.verificationChallenges.delete(key);
    dbStore.save();
    res.json({ account: sanitizeClientAccount(account) });
  });

  router.post('/client/addresses', clientAuthGuard, (req: ClientAuthenticatedRequest, res) => {
    const cust = dbStore.customers.find((c) => c.id === req.clientAccount!.customerId);
    if (!cust) {
      res.status(404).json({ error: 'Profil client introuvable.' });
      return;
    }
    const body = req.body ?? {};
    const label = sanitizeText(body.label, 80);
    const street = sanitizeText(body.street, 200);
    const city = sanitizeText(body.city, 100);
    if (!label || !street || !city) {
      res.status(400).json({ error: 'Libellé, rue et ville requis.' });
      return;
    }
    const isDefault = Boolean(body.isDefault || cust.addresses.length === 0);
    if (isDefault) {
      cust.addresses.forEach((a) => {
        a.isDefault = false;
      });
    }
    cust.addresses.push({
      id: `addr-${crypto.randomUUID().slice(0, 8)}`,
      label,
      street,
      city,
      postalCode: sanitizeText(body.postalCode ?? '101', 20),
      isDefault,
      isBilling: Boolean(body.isBilling),
    });
    dbStore.save();
    res.status(201).json({ addresses: cust.addresses });
  });

  router.delete('/client/addresses/:id', clientAuthGuard, (req: ClientAuthenticatedRequest, res) => {
    const cust = dbStore.customers.find((c) => c.id === req.clientAccount!.customerId);
    if (!cust) {
      res.status(404).json({ error: 'Profil client introuvable.' });
      return;
    }
    cust.addresses = cust.addresses.filter((a) => a.id !== req.params.id);
    dbStore.save();
    res.json({ addresses: cust.addresses });
  });

  router.post('/client/favorites/products/:id', clientAuthGuard, (req: ClientAuthenticatedRequest, res) => {
    const account = dbStore.clientAccounts.find((c) => c.id === req.clientAccount!.id)!;
    const pid = String(req.params.id);
    if (account.favoriteProductIds.includes(pid)) {
      account.favoriteProductIds = account.favoriteProductIds.filter((x) => x !== pid);
    } else {
      account.favoriteProductIds.unshift(pid);
    }
    dbStore.save();
    res.json({ favoriteProductIds: account.favoriteProductIds });
  });

  router.post('/client/favorites/stores/:id', clientAuthGuard, (req: ClientAuthenticatedRequest, res) => {
    const account = dbStore.clientAccounts.find((c) => c.id === req.clientAccount!.id)!;
    const sid = String(req.params.id);
    if (account.favoriteStoreIds.includes(sid)) {
      account.favoriteStoreIds = account.favoriteStoreIds.filter((x) => x !== sid);
    } else {
      account.favoriteStoreIds.unshift(sid);
    }
    dbStore.save();
    res.json({ favoriteStoreIds: account.favoriteStoreIds });
  });

  router.get('/client/orders', clientAuthGuard, (req: ClientAuthenticatedRequest, res) => {
    const account = req.clientAccount!;
    const orders = dbStore.orders.filter(
      (o) =>
        o.customerId === account.customerId ||
        (account.email && o.customerEmail?.toLowerCase() === account.email.toLowerCase()),
    );
    const orderIds = new Set(orders.map((o) => o.id));
    const payments = dbStore.payments.filter((p) => orderIds.has(p.orderId));
    const returns = dbStore.returnRequests.filter((r) => r.clientId === account.id || orderIds.has(r.orderId));
    res.json({ orders, payments, returns });
  });

  router.get('/client/loyalty', clientAuthGuard, (req: ClientAuthenticatedRequest, res) => {
    const summary = dbStore.getClientLoyaltySummary(req.clientAccount!.id);
    res.json(summary);
  });

  router.get('/client/orders/:id/tracking', clientAuthGuard, (req: ClientAuthenticatedRequest, res) => {
    const account = req.clientAccount!;
    const result = dbStore.getOrderTrackingLocation(String(req.params.id ?? ''), {
      customerId: account.customerId,
      email: account.email,
    });
    if (!result.ok) {
      res.status(404).json({ error: result.error });
      return;
    }
    res.json(result);
  });

  router.post('/client/orders/:id/return', clientAuthGuard, (req: ClientAuthenticatedRequest, res) => {
    const account = req.clientAccount!;
    const order = dbStore.orders.find((o) => o.id === req.params.id && o.customerId === account.customerId);
    if (!order) {
      res.status(404).json({ error: 'Commande introuvable pour ce compte.' });
      return;
    }
    const reason = sanitizeText(req.body?.reason, 1000);
    if (reason.length < 5) {
      res.status(400).json({ error: 'Veuillez préciser le motif du retour (5 caractères min).' });
      return;
    }
    const shipmentId = req.body?.shipmentId ? sanitizeText(req.body.shipmentId, 100) : undefined;
    if (shipmentId && !order.shipments?.some((shipment) => shipment.id === shipmentId && shipment.status === 'delivered')) {
      res.status(400).json({ error: 'Expédition livrée invalide pour ce retour.' });
      return;
    }
    const reqObj = {
      id: `ret-${crypto.randomUUID().slice(0, 8)}`,
      clientId: account.id,
      orderId: order.id,
      orderNumber: order.orderNumber,
      itemSummary: sanitizeText(req.body?.itemSummary || order.items.map((i) => i.productName).join(', '), 300),
      reason,
      status: 'requested' as const,
      shipmentId,
      createdAt: new Date().toISOString(),
    };
    dbStore.returnRequests.unshift(reqObj);
    dbStore.save();
    res.status(201).json({ returnRequest: reqObj });
  });

  router.get('/client/products/:id/review-eligibility', clientAuthGuard, (req: ClientAuthenticatedRequest, res) => {
    const account = req.clientAccount!;
    const product = dbStore.products.find((p) => p.id === req.params.id);
    if (!product) {
      res.status(404).json({ error: 'Produit introuvable.' });
      return;
    }
    const hasPurchased = dbStore.orders.some(
      (o) =>
        o.customerId === account.customerId &&
        o.status !== 'cancelled' &&
        o.status !== 'refunded' &&
        (o.paymentStatus === 'paid' || Boolean(o.cashOnDelivery)) &&
        o.items.some((i) => i.productId === product.id),
    );
    const alreadyReviewed = dbStore.reviews.some(
      (r) => r.productId === product.id && r.customerId === account.customerId,
    );
    res.json({ hasPurchased, alreadyReviewed });
  });

  router.post('/client/reviews/upload', clientAuthGuard, publicWriteLimiter, (req: ClientAuthenticatedRequest, res) => {
    const saved = reviewPhotoStore.save({ dataBase64: req.body?.dataBase64 });
    if (!saved.ok) {
      res.status(400).json({ error: saved.error });
      return;
    }
    res.status(201).json({ url: saved.url, filename: saved.filename });
  });

  router.post('/client/products/:id/reviews', clientAuthGuard, (req: ClientAuthenticatedRequest, res) => {
    const account = req.clientAccount!;
    const product = dbStore.products.find((p) => p.id === req.params.id);
    if (!product) {
      res.status(404).json({ error: 'Produit introuvable.' });
      return;
    }
    const rawRating = Number(req.body?.rating);
    const rating = Number.isFinite(rawRating)
      ? Math.min(5, Math.max(1, Math.round(rawRating)))
      : 5;
    const title = sanitizeText(req.body?.title, 120);
    const comment = sanitizeText(req.body?.comment, 1500);
    if (!title || !comment) {
      res.status(400).json({ error: 'Titre et commentaire obligatoires.' });
      return;
    }

    const rawPhotos = Array.isArray(req.body?.photos) ? req.body.photos : [];
    if (rawPhotos.length > 4) {
      res.status(400).json({ error: 'Maximum 4 photos par avis.' });
      return;
    }
    const validatedPhotos: string[] = [];
    for (const candidate of rawPhotos) {
      if (!reviewPhotoStore.isValidPhotoUrl(candidate)) {
        res.status(400).json({ error: 'Une ou plusieurs photos jointes sont invalides.' });
        return;
      }
      if (!validatedPhotos.includes(candidate)) {
        validatedPhotos.push(candidate);
      }
    }

    const verifiedPurchase = dbStore.orders.some(
      (o) =>
        o.customerId === account.customerId &&
        o.status !== 'cancelled' &&
        o.status !== 'refunded' &&
        (o.paymentStatus === 'paid' || Boolean(o.cashOnDelivery)) &&
        o.items.some((i) => i.productId === product.id),
    );

    if (!verifiedPurchase) {
      res.status(403).json({
        error: 'Seuls les clients authentifiés ayant acheté ce produit peuvent laisser une note et un commentaire.',
      });
      return;
    }

    const review: ProductReview = {
      id: `rev-${crypto.randomUUID().slice(0, 8)}`,
      productId: product.id,
      customerId: account.customerId,
      authorName: account.name,
      rating,
      title,
      comment,
      verifiedPurchase: true,
      photos: validatedPhotos,
      helpfulCount: 0,
      helpfulVoterIds: [],
      createdAt: new Date().toISOString(),
    };
    dbStore.reviews.unshift(review);

    recalculateProductRating(product.id);
    dbStore.save();

    res.status(201).json({ review: toPublicReview(review, account.id, account.customerId) });
  });

  router.put('/client/products/:id/reviews/:reviewId', clientAuthGuard, (req: ClientAuthenticatedRequest, res) => {
    const account = req.clientAccount!;
    const product = dbStore.products.find((p) => p.id === req.params.id);
    if (!product) {
      res.status(404).json({ error: 'Produit introuvable.' });
      return;
    }
    const review = dbStore.reviews.find(
      (r) => r.id === req.params.reviewId && r.productId === product.id,
    );
    if (!review) {
      res.status(404).json({ error: 'Avis introuvable.' });
      return;
    }
    if (review.customerId !== account.customerId) {
      res.status(403).json({ error: 'Vous ne pouvez modifier que vos propres avis.' });
      return;
    }
    const rawRating = Number(req.body?.rating);
    const rating = Number.isFinite(rawRating)
      ? Math.min(5, Math.max(1, Math.round(rawRating)))
      : review.rating;
    const title = sanitizeText(req.body?.title, 120);
    const comment = sanitizeText(req.body?.comment, 1500);
    if (!title || !comment) {
      res.status(400).json({ error: 'Titre et commentaire obligatoires.' });
      return;
    }
    const rawPhotos = Array.isArray(req.body?.photos) ? req.body.photos : review.photos ?? [];
    if (rawPhotos.length > 4) {
      res.status(400).json({ error: 'Maximum 4 photos par avis.' });
      return;
    }
    const validatedPhotos: string[] = [];
    for (const candidate of rawPhotos) {
      if (!reviewPhotoStore.isValidPhotoUrl(candidate)) {
        res.status(400).json({ error: 'Une ou plusieurs photos jointes sont invalides.' });
        return;
      }
      if (!validatedPhotos.includes(candidate)) {
        validatedPhotos.push(candidate);
      }
    }
    review.rating = rating;
    review.title = title;
    review.comment = comment;
    review.photos = validatedPhotos;
    review.updatedAt = new Date().toISOString();
    recalculateProductRating(product.id);
    dbStore.save();
    res.json({ review: toPublicReview(review, account.id, account.customerId) });
  });

  router.delete('/client/products/:id/reviews/:reviewId', clientAuthGuard, (req: ClientAuthenticatedRequest, res) => {
    const account = req.clientAccount!;
    const idx = dbStore.reviews.findIndex(
      (r) => r.id === req.params.reviewId && r.productId === req.params.id,
    );
    if (idx === -1) {
      res.status(404).json({ error: 'Avis introuvable.' });
      return;
    }
    if (dbStore.reviews[idx].customerId !== account.customerId) {
      res.status(403).json({ error: 'Vous ne pouvez supprimer que vos propres avis.' });
      return;
    }
    const removed = dbStore.reviews.splice(idx, 1)[0];
    recalculateProductRating(removed.productId);
    dbStore.save();
    res.json({ ok: true, deletedId: removed.id });
  });

  router.post('/client/products/:id/reviews/:reviewId/helpful', clientAuthGuard, publicWriteLimiter, (req: ClientAuthenticatedRequest, res) => {
    const account = req.clientAccount!;
    const review = dbStore.reviews.find(
      (r) => r.id === req.params.reviewId && r.productId === req.params.id,
    );
    if (!review) {
      res.status(404).json({ error: 'Avis introuvable.' });
      return;
    }
    const voters = Array.isArray(review.helpfulVoterIds) ? [...review.helpfulVoterIds] : [];
    const idx = voters.indexOf(account.id);
    let hasVotedHelpful: boolean;
    if (idx === -1) {
      voters.push(account.id);
      hasVotedHelpful = true;
    } else {
      voters.splice(idx, 1);
      hasVotedHelpful = false;
    }
    review.helpfulVoterIds = voters;
    review.helpfulCount = voters.length;
    dbStore.save();
    res.json({
      reviewId: review.id,
      helpfulCount: review.helpfulCount,
      hasVotedHelpful,
    });
  });

  router.get('/client/reviews', clientAuthGuard, (req: ClientAuthenticatedRequest, res) => {
    const account = req.clientAccount!;
    const reviews = dbStore.reviews
      .filter((r) => r.customerId === account.customerId)
      .map((r) => toPublicReview(r, account.id, account.customerId));
    res.json({ reviews });
  });

  router.get('/client/support', clientAuthGuard, (req: ClientAuthenticatedRequest, res) => {
    const tickets = dbStore.supportTickets.filter((t) => t.clientId === req.clientAccount!.id);
    res.json({ tickets });
  });

  router.get('/client/quotes', clientAuthGuard, (req: ClientAuthenticatedRequest, res) => {
    const quotes = dbStore.quoteRequests.filter((q) => q.clientId === req.clientAccount!.id);
    res.json({ quotes });
  });

  router.get('/client/b2b/quotes', clientAuthGuard, (req: ClientAuthenticatedRequest, res) => {
    const rfqs = dbStore.b2bRfqs.filter(
      (r) => r.clientId === req.clientAccount!.id || r.customerId === req.clientAccount!.customerId,
    );
    res.json({ rfqs });
  });

  router.get('/client/after-sales', clientAuthGuard, (req: ClientAuthenticatedRequest, res) => {
    const cases = dbStore.afterSalesCases.filter((c) => c.clientId === req.clientAccount!.id);
    res.json({ cases });
  });

  router.post('/client/after-sales', clientAuthGuard, (req: ClientAuthenticatedRequest, res) => {
    const account = req.clientAccount!;
    const body = req.body ?? {};
    const validTypes: AfterSalesCase['type'][] = ['return', 'exchange', 'repair', 'dispute'];
    const caseType = validTypes.includes(body.type) ? (body.type as AfterSalesCase['type']) : 'return';
    const result = dbStore.createAfterSalesCase({
      clientId: account.id,
      customerId: account.customerId,
      orderId: sanitizeText(body.orderId, 80),
      type: caseType,
      itemSummary: body.itemSummary ? sanitizeText(body.itemSummary, 300) : undefined,
      reason: sanitizeText(body.reason, 1000),
    });
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.status(201).json({ afterSalesCase: result.afterSalesCase });
  });

  router.post('/client/after-sales/:id/messages', clientAuthGuard, (req: ClientAuthenticatedRequest, res) => {
    const account = req.clientAccount!;
    const result = dbStore.replyAfterSalesCase(
      String(req.params.id),
      account.id,
      account.name,
      sanitizeText(req.body?.body, 1500),
    );
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.status(201).json({ afterSalesCase: result.afterSalesCase });
  });

  // M00 — Messagerie client (réclamations vers l'admin de la boutique)
  router.get('/client/messenger/conversations', clientAuthGuard, (req: ClientAuthenticatedRequest, res) => {
    const account = req.clientAccount!;
    res.json({ conversations: dbStore.listMessengerConversationsForClient(account.id) });
  });

  router.post('/client/messenger/conversations', clientAuthGuard, (req: ClientAuthenticatedRequest, res) => {
    const account = req.clientAccount!;
    const subject = sanitizeText(req.body?.subject ?? 'Réclamation', 160);
    const admin =
      dbStore.staffUsers.find((u) => u.active && u.role === 'ADMIN') ??
      dbStore.staffUsers.find((u) => u.active && u.role === 'SUPERADMIN');
    if (!admin) {
      res.status(503).json({ error: 'Aucun administrateur disponible pour le moment.' });
      return;
    }
    const result = dbStore.createMessengerConversation(
      { type: 'client', id: account.id },
      { kind: 'ADMIN_CLIENT', participantType: 'staff', participantId: admin.id, subject },
    );
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.status(201).json({ conversation: result.conversation });
  });

  router.get('/client/messenger/conversations/:id/messages', clientAuthGuard, (req: ClientAuthenticatedRequest, res) => {
    const account = req.clientAccount!;
    const result = dbStore.getMessengerMessages({ type: 'client', id: account.id }, String(req.params.id));
    if (!result.ok) {
      res.status(403).json({ error: result.error });
      return;
    }
    dbStore.markMessengerConversationRead({ type: 'client', id: account.id }, String(req.params.id));
    res.json({ conversation: result.conversation, messages: result.messages });
  });

  router.post('/client/messenger/conversations/:id/messages', clientAuthGuard, (req: ClientAuthenticatedRequest, res) => {
    const account = req.clientAccount!;
    const result = dbStore.postMessengerMessage({ type: 'client', id: account.id }, String(req.params.id), {
      body: sanitizeText(req.body?.body ?? '', 4000),
    });
    if (!result.ok) {
      res.status(403).json({ error: result.error });
      return;
    }
    res.status(201).json({ message: result.message });
  });

  router.post('/client/orders/:id/rate-delivery', clientAuthGuard, (req: ClientAuthenticatedRequest, res) => {
    const account = req.clientAccount!;
    const result = dbStore.rateOrderDelivery(
      String(req.params.id),
      account.customerId,
      Number(req.body?.rating ?? 5),
      sanitizeText(req.body?.comment, 800),
    );
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ order: result.order });
  });

  router.get('/client/notifications', clientAuthGuard, (req: ClientAuthenticatedRequest, res) => {
    const notifications = dbStore.notifications.filter((n) => n.clientId === req.clientAccount!.id);
    res.json({ notifications });
  });

  router.post('/client/notifications/read-all', clientAuthGuard, (req: ClientAuthenticatedRequest, res) => {
    dbStore.notifications.forEach((n) => {
      if (n.clientId === req.clientAccount!.id) n.read = true;
    });
    dbStore.save();
    res.json({ ok: true });
  });

  router.get('/client/sessions', clientAuthGuard, (req: ClientAuthenticatedRequest, res) => {
    const sessions = dbStore.clientSessions
      .filter((s) => s.clientId === req.clientAccount!.id)
      .map((s) => ({ ...s, isCurrent: s.id === req.clientSessionId }));
    res.json({ sessions });
  });

  router.delete('/client/sessions/:id', clientAuthGuard, (req: ClientAuthenticatedRequest, res) => {
    const sess = dbStore.clientSessions.find(
      (s) => s.id === req.params.id && s.clientId === req.clientAccount!.id,
    );
    if (!sess) {
      res.status(404).json({ error: 'Session introuvable.' });
      return;
    }
    sess.revokedAt = new Date().toISOString();
    dbStore.save();
    res.json({ ok: true });
  });

  router.get('/client/library', clientAuthGuard, (req: ClientAuthenticatedRequest, res) => {
    const entries = dbStore.getClientDigitalLibrary(req.clientAccount!);
    const downloads = dbStore.downloadLogs.filter((d) => d.clientId === req.clientAccount!.id);
    res.json({ entries, downloads });
  });

  router.post('/client/library/:productId/progress', clientAuthGuard, (req: ClientAuthenticatedRequest, res) => {
    const account = req.clientAccount!;
    const entries = dbStore.getClientDigitalLibrary(account);
    const entry = entries.find((e) => e.productId === req.params.productId);
    if (!entry) {
      res.status(403).json({ error: 'Accès refusé : ce contenu numérique n’a pas été acheté.' });
      return;
    }

    const key = `${account.id}:${entry.productId}`;
    const curr = dbStore.digitalProgress.get(key) ?? { completedModuleIds: [] };
    const moduleId = req.body?.moduleId ? String(req.body.moduleId) : undefined;
    if (moduleId && req.body?.completed === true && !curr.completedModuleIds.includes(moduleId)) {
      curr.completedModuleIds.push(moduleId);
    }
    if (moduleId && typeof req.body?.playbackSeconds === 'number') {
      curr.lastVideoModuleId = moduleId;
      curr.lastPlaybackSeconds = Math.max(0, Math.round(req.body.playbackSeconds));
    }
    dbStore.digitalProgress.set(key, curr);
    dbStore.save();
    res.json({ entries: dbStore.getClientDigitalLibrary(account) });
  });

  router.get('/client/library/:productId/download/:moduleId', clientAuthGuard, (req: ClientAuthenticatedRequest, res) => {
    const account = req.clientAccount!;
    const entries = dbStore.getClientDigitalLibrary(account);
    const entry = entries.find((e) => e.productId === req.params.productId);
    if (!entry) {
      res.status(403).json({ error: 'Accès refusé : achat payé requis pour télécharger ce contenu.' });
      return;
    }
    const mod = entry.modules.find((m) => m.id === req.params.moduleId);
    if (!mod) {
      res.status(404).json({ error: 'Module ou fichier introuvable.' });
      return;
    }

    const cleanFileName = safeDownloadFileName(mod.downloadFileName);
    const log = {
      id: `dl-${crypto.randomUUID().slice(0, 8)}`,
      clientId: account.id,
      productId: entry.productId,
      moduleId: mod.id,
      fileName: cleanFileName,
      downloadedAt: new Date().toISOString(),
    };
    dbStore.downloadLogs.unshift(log);
    dbStore.save();

    const content = [
      `TECHBOUTIQUE — LICENCE NUMERIQUE NOMINATIVE`,
      `==========================================`,
      `Produit : ${entry.productName}`,
      `Boutique : ${entry.storeName}`,
      `Module : ${mod.title} (${mod.format.toUpperCase()} · ${mod.durationLabel})`,
      `Commande : ${entry.orderNumber}`,
      `Titulaire : ${account.name}`,
      `Date de téléchargement : ${log.downloadedAt}`,
      ``,
      `CONTENU / EXTRAIT DE TRAVAIL :`,
      mod.previewText,
    ].join('\n');

    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${cleanFileName}"`);
    res.send(content);
  });

  // =========================================================================
  // STAFF AUTHENTICATION (HttpOnly tb_session + Bearer + CSRF + Revocation)
  // =========================================================================

  router.post('/auth/login', (req, res) => {
    const email = sanitizeText(req.body?.email ?? '', 160).toLowerCase();
    const password = String(req.body?.password ?? '');
    if (!email || !password) {
      res.status(400).json({ error: 'Email et mot de passe requis.' });
      return;
    }

    const rateKey = `staff:${email}:${req.ip || 'local'}`;
    const limitCheck = checkLoginRateLimit(rateKey);
    if (!limitCheck.allowed) {
      res.status(429).json({
        error: `Trop de tentatives staff échouées. Réessayez dans ${limitCheck.retryAfterSec} seconde(s).`,
        retryAfterSec: limitCheck.retryAfterSec,
      });
      return;
    }

    const user = dbStore.staffUsers.find((u) => u.email.toLowerCase() === email);
    if (!user || !user.active || !verifyPassword(password, user.passwordHash)) {
      const failState = recordLoginFailure(rateKey);
      res.status(failState.blocked ? 429 : 401).json({
        error: failState.blocked
          ? 'Accès temporairement verrouillé suite à plusieurs tentatives incorrectes.'
          : `Identifiants invalides (${failState.remaining} essai(s) restant(s)).`,
      });
      return;
    }

    // MFA imposée pour les comptes privilégiés disposant d'un facteur vérifié.
    const privileged = user.role === 'SUPERADMIN' || user.role === 'ADMIN';
    const mfaFactor = dbStore.getMfaFactor(user.id);
    if (privileged && mfaFactor && (mfaFactor.status === 'VERIFIED' || mfaFactor.status === 'PENDING')) {
      const code = sanitizeText(req.body?.mfaCode ?? '', 12);
      if (!code || !dbStore.verifyMfaFactor(user.id, code).ok) {
        res.status(401).json({ error: 'Code MFA requis.', mfaRequired: true });
        return;
      }
    }
    clearLoginFailures(rateKey);
    const staffSession = dbStore.createStaffSession(
      user,
      sanitizeText(req.headers['user-agent'] || 'Navigateur Back-Office', 64),
      req.ip || '127.0.0.1',
    );
    const token = signSessionToken({ userId: user.id, role: user.role, sessionId: staffSession.id });
    const csrfToken = crypto.randomBytes(24).toString('hex');

    const maxAge = 8 * 3600 * 1000;
    res.cookie('tb_session', token, sessionCookieOptions(req, { httpOnly: true, maxAge }));
    res.cookie('tb_csrf', csrfToken, sessionCookieOptions(req, { httpOnly: false, maxAge }));

    res.json({
      user: sanitizeUser(user),
      token,
      csrfToken,
    });
  });

  router.post('/auth/demo-signin', (req, res) => {
    if (process.env.ALLOW_DEMO_AUTH !== 'true' || process.env.NODE_ENV === 'production') {
      res.status(403).json({ error: 'Connexion sans mot de passe désactivée par politique de sécurité.' });
      return;
    }
    const email = sanitizeText(req.body?.email ?? '', 160).toLowerCase();
    const user = dbStore.staffUsers.find((u) => u.email.toLowerCase() === email && u.active);
    if (!user) {
      res.status(404).json({ error: 'Profil introuvable.' });
      return;
    }

    const staffSession = dbStore.createStaffSession(user, 'Session Autorisée', req.ip || '127.0.0.1');
    const token = signSessionToken({ userId: user.id, role: user.role, sessionId: staffSession.id });
    const csrfToken = crypto.randomBytes(24).toString('hex');

    const maxAge = 8 * 3600 * 1000;
    res.cookie('tb_session', token, sessionCookieOptions(req, { httpOnly: true, maxAge }));
    res.cookie('tb_csrf', csrfToken, sessionCookieOptions(req, { httpOnly: false, maxAge }));

    res.json({
      user: sanitizeUser(user),
      token,
      csrfToken,
    });
  });

  router.post('/auth/logout', async (req, res) => {
    const cookies = parseCookies(req.headers.cookie);
    const token = req.headers.authorization?.startsWith('Bearer ')
      ? req.headers.authorization.slice(7).trim()
      : cookies.tb_session;
    try {
      if (token) {
        const payload = verifySessionToken(token);
        if (payload?.sessionId) {
          dbStore.revokeStaffSession(payload.sessionId);
          await dbStore.flushRemoteSync();
        }
      }
    } catch (error) {
      console.error('[auth] Staff logout revocation failed:', error);
      clearStaffSessionCookies(res, req);
      res.status(503).json({ error: 'Session locale fermée, mais la révocation serveur a échoué. Réessayez lorsque la connexion sera rétablie.' });
      return;
    }
    clearStaffSessionCookies(res, req);
    res.json({ ok: true });
  });

  router.get('/auth/me', optionalStaffAuthGuard, (req: AuthenticatedRequest, res) => {
    res.json({ user: req.staffUser ?? null });
  });

  // M00 — Récupération de mot de passe (réponse neutre, anti-énumération)
  router.post('/auth/forgot-password', authWriteLimiter, (req, res) => {
    const email = sanitizeText(req.body?.email ?? '', 160).toLowerCase();
    if (email) {
      const user = dbStore.staffUsers.find((u) => u.email.toLowerCase() === email);
      if (user) {
        dbStore.createOneTimeToken(user.id, 'PASSWORD_RESET', 30 * 60, { email });
      }
    }
    res.json({ ok: true, message: 'Si un compte existe, un lien de réinitialisation a été envoyé.' });
  });

  router.post('/auth/reset-password', (req, res) => {
    const token = sanitizeText(req.body?.token ?? '', 200);
    const newPassword = String(req.body?.newPassword ?? '');
    if (!token || !newPassword) {
      res.status(400).json({ error: 'Jeton et nouveau mot de passe requis.' });
      return;
    }
    const strength = validatePasswordStrength(newPassword);
    if (!strength.ok) {
      res.status(400).json({ error: strength.error });
      return;
    }
    const consumed = dbStore.consumeOneTimeToken(token);
    if (!consumed.ok) {
      res.status(400).json({ error: consumed.error });
      return;
    }
    if (consumed.record.purpose !== 'PASSWORD_RESET' || !consumed.record.userId) {
      res.status(400).json({ error: 'Jeton invalide.' });
      return;
    }
    const user = dbStore.staffUsers.find((u) => u.id === consumed.record.userId);
    if (!user) {
      res.status(400).json({ error: 'Jeton invalide.' });
      return;
    }
    user.passwordHash = hashPassword(newPassword);
    dbStore.revokeAllStaffSessions(user.id);
    dbStore.addAudit({
      entityType: 'user',
      entityId: user.id,
      action: 'auth.password.reset',
      actorId: user.id,
      actorName: user.name,
      storeId: null,
      summary: `Réinitialisation mot de passe ${user.email}`,
    });
    dbStore.save();
    res.json({ ok: true });
  });

  // M00 — Acceptation d'invitation (compte existant : rattache l'affectation)
  router.post('/auth/invitations/accept', (req, res) => {
    const token = sanitizeText(req.body?.token ?? '', 200);
    const password = String(req.body?.password ?? '');
    if (!token) {
      res.status(400).json({ error: 'Jeton requis.' });
      return;
    }
    const consumed = dbStore.consumeOneTimeToken(token);
    if (!consumed.ok) {
      res.status(400).json({ error: consumed.error });
      return;
    }
    if (consumed.record.purpose !== 'INVITATION') {
      res.status(400).json({ error: 'Jeton invalide.' });
      return;
    }
    const result = dbStore.acceptInvitation(consumed.record, password);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ ok: true, user: result.user });
  });

  // M00 — MFA enrollment / vérification
  router.post('/auth/mfa/enroll', staffAuthGuard, (req: AuthenticatedRequest, res) => {
    const { factor, secret, otpauthUrl } = dbStore.createMfaFactor(req.staffUser!.id);
    res.status(201).json({ factorId: factor.id, secret, otpauthUrl });
  });

  router.post('/auth/mfa/verify', staffAuthGuard, (req: AuthenticatedRequest, res) => {
    const code = sanitizeText(req.body?.code ?? '', 12);
    const result = dbStore.verifyMfaFactor(req.staffUser!.id, code);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ ok: true, verifiedAt: result.factor.verifiedAt });
  });

  router.get('/auth/mfa/status', staffAuthGuard, (req: AuthenticatedRequest, res) => {
    const factor = dbStore.getMfaFactor(req.staffUser!.id);
    res.json({ enabled: factor?.status === 'VERIFIED', status: factor?.status ?? 'NONE' });
  });

  router.post('/auth/mfa/disable', staffAuthGuard, (req: AuthenticatedRequest, res) => {
    dbStore.disableMfaFactor(req.staffUser!.id);
    res.json({ ok: true });
  });

  // =========================================================================
  // PROTECTED BACK-OFFICE & POS ROUTES
  // =========================================================================

  router.get('/categories', staffAuthGuard, requirePermissions('catalog.view'), (_req, res) => {
    res.json({ categories: dbStore.categories });
  });

  // --- GET /categories/tree — Vue arborescente (TECH-CATEGORY §29) ---
  router.get('/categories/tree', staffAuthGuard, requirePermissions('catalog.view'), (req: AuthenticatedRequest, res) => {
    const rootId = req.query.rootId as string | undefined;
    const maxDepth = req.query.maxDepth ? Number(req.query.maxDepth) : undefined;
    const status = req.query.status as string | undefined;

    const buildTree = (parentId: string | null, currentDepth: number): any[] => {
      if (maxDepth !== undefined && currentDepth > maxDepth) return [];
      return dbStore.categories
        .filter((c) => c.parentId === parentId)
        .filter((c) => !status || c.status === status)
        .sort((a, b) => a.order - b.order)
        .map((c) => ({
          id: c.id,
          name: c.name,
          code: c.code,
          slug: c.slug,
          status: c.status,
          level: c.level,
          order: c.order,
          productCount: dbStore.products.filter((p) => p.categoryId === c.id).length,
          children: buildTree(c.id, currentDepth + 1),
        }));
    };

    if (rootId) {
      const root = dbStore.categories.find((c) => c.id === rootId);
      if (!root) {
        res.status(404).json({ error: 'Catégorie racine introuvable.' });
        return;
      }
      res.json({ tree: buildTree(rootId, 0) });
    } else {
      res.json({ tree: buildTree(null, 0) });
    }
  });

  // --- POST /categories/reorder — Réordonnancement batch (TECH-CATEGORY §34) ---
  router.post('/categories/reorder', staffAuthGuard, requirePermissions('categories.reorder'), (req: AuthenticatedRequest, res) => {
    const items = req.body?.items as Array<{ id: string; sortOrder: number }> | undefined;
    if (!Array.isArray(items) || items.length === 0) {
      res.status(400).json({ error: 'Liste d\'éléments à réordonner requise.' });
      return;
    }
    const actor = req.staffUser!;
    dbStore.runAtomic(() => {
      for (const item of items) {
        const cat = dbStore.categories.find((c) => c.id === item.id);
        if (cat) {
          cat.order = Math.max(0, Math.round(item.sortOrder));
          cat.version = (cat.version ?? 1) + 1;
        }
      }
      dbStore.save();
    });
    res.json({ ok: true, count: items.length });
  });

  // --- GET /categories/:id/product-schema — Schéma produit pour le wizard (TECH-CATEGORY §65) ---
  router.get('/categories/:id/product-schema', staffAuthGuard, requirePermissions('catalog.view'), (req: AuthenticatedRequest, res) => {
    const cat = dbStore.categories.find((c) => c.id === req.params.id);
    if (!cat) {
      res.status(404).json({ error: 'Catégorie introuvable.' });
      return;
    }
    // Compute inherited attributes
    const ancestors: Category[] = [];
    let current = cat.parentId ? dbStore.categories.find((c) => c.id === cat.parentId) : undefined;
    const visited = new Set<string>();
    while (current && !visited.has(current.id)) {
      visited.add(current.id);
      ancestors.unshift(current);
      current = current.parentId ? dbStore.categories.find((c) => c.id === current!.parentId) : undefined;
    }
    const inheritedAttrs = ancestors.flatMap((a) => a.attributes ?? []);
    const ownAttrs = cat.attributes ?? [];
    const allAttrs = [...inheritedAttrs, ...ownAttrs];
    const activeAttrs = allAttrs.filter((a) => a.active !== false);
    const requiredAttrs = activeAttrs.filter((a) => a.required);

    res.json({
      category: {
        id: cat.id,
        name: cat.name,
        code: cat.code,
        slug: cat.slug,
        status: cat.status,
        level: cat.level,
        channels: cat.channels,
      },
      attributes: allAttrs.map((a) => ({
        key: a.key,
        label: a.label,
        fieldType: a.fieldType ?? 'text',
        values: a.values ?? [],
        required: !!a.required,
        unit: a.unit,
        filterable: a.filterable,
        comparable: !!a.comparable,
        variantAxis: !!a.variantAxis,
        storeVisible: a.storeVisible !== false,
        active: a.active !== false,
        groupId: a.groupId,
        order: a.order,
        description: a.description,
        placeholder: a.placeholder,
        defaultValue: a.defaultValue,
      })),
      requiredAttributes: requiredAttrs.map((a) => ({
        key: a.key,
        label: a.label,
        fieldType: a.fieldType ?? 'text',
        values: a.values ?? [],
        unit: a.unit,
        placeholder: a.placeholder,
        defaultValue: a.defaultValue,
        description: a.description,
      })),
      variantAxes: activeAttrs.filter((a) => a.variantAxis).map((a) => ({
        key: a.key,
        label: a.label,
        values: a.values ?? [],
      })),
      filters: activeAttrs.filter((a) => a.filterable).map((a) => ({
        key: a.key,
        label: a.label,
        fieldType: a.fieldType ?? 'text',
        values: a.values ?? [],
        unit: a.unit,
      })),
    });
  });

  router.post('/categories', staffAuthGuard, requirePermissions('categories.manage'), (req: AuthenticatedRequest, res) => {
    const result = dbStore.createCategory(req.staffUser!, req.body ?? {});
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.status(201).json({ category: result.category });
  });

  router.put('/categories/:id', staffAuthGuard, requirePermissions('categories.manage'), (req: AuthenticatedRequest, res) => {
    const result = dbStore.updateCategory(req.staffUser!, String(req.params.id), req.body ?? {});
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ category: result.category });
  });

  router.delete('/categories/:id', staffAuthGuard, requirePermissions('categories.manage'), (req: AuthenticatedRequest, res) => {
    const result = dbStore.deleteCategory(req.staffUser!, String(req.params.id));
    if (!result.ok) {
      res.status(409).json({ error: result.error });
      return;
    }
    res.json({ ok: true });
  });

  // --- Category lifecycle endpoints (SECURITY-TEST-CATEGORY) ---

  router.put('/categories/:id/move', staffAuthGuard, requirePermissions('categories.move'), (req: AuthenticatedRequest, res) => {
    const actor = req.staffUser!;
    const id = String(req.params.id);
    const category = dbStore.categories.find((c) => c.id === id);
    if (!category) {
      res.status(404).json({ error: 'Catégorie introuvable.' });
      return;
    }
    const newParentId = req.body?.parentId ?? null;
    // Loop validation
    if (wouldCreateCategoryCycle(id, newParentId, dbStore.categories)) {
      res.status(409).json({ code: 'CATEGORY_HIERARCHY_LOOP', error: 'Boucle hiérarchique détectée.' });
      return;
    }
    // Depth validation
    const newLevel = newParentId
      ? (dbStore.categories.find((c) => c.id === newParentId)?.level ?? 0) + 1
      : 0;
    if (newLevel > 5) {
      res.status(400).json({ code: 'CATEGORY_MAX_DEPTH_EXCEEDED', error: 'Profondeur maximale (5 niveaux) dépassée.' });
      return;
    }
    const result = dbStore.updateCategory(actor, id, { parentId: newParentId, level: newLevel });
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ category: result.category });
  });

  router.put('/categories/:id/reorder', staffAuthGuard, requirePermissions('categories.reorder'), (req: AuthenticatedRequest, res) => {
    const actor = req.staffUser!;
    const id = String(req.params.id);
    const order = Number(req.body?.order);
    if (!Number.isFinite(order) || order < 0) {
      res.status(400).json({ error: 'Ordre invalide.' });
      return;
    }
    const result = dbStore.updateCategory(actor, id, { order: Math.round(order) });
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ category: result.category });
  });

  router.post('/categories/:id/archive', staffAuthGuard, requirePermissions('categories.archive'), (req: AuthenticatedRequest, res) => {
    const actor = req.staffUser!;
    const result = dbStore.setCategoryStatus(actor, String(req.params.id), 'archived');
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ category: result.category });
  });

  router.post('/categories/:id/restore', staffAuthGuard, requirePermissions('categories.restore'), (req: AuthenticatedRequest, res) => {
    const actor = req.staffUser!;
    const result = dbStore.setCategoryStatus(actor, String(req.params.id), 'active');
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ category: result.category });
  });

  // --- Attribute endpoints (SECURITY-TEST-ATTRIBUTE) ---
  const VALID_ATTR_FIELD_TYPES = new Set<NonNullable<AttributeDefinition['fieldType']>>([
    'text',
    'textarea',
    'number',
    'select',
    'multiselect',
    'boolean',
    'color',
    'date',
    'url',
    'file',
    'image',
  ]);

  const normalizeAttributeKey = (raw: unknown): string => {
    const cleaned = String(raw ?? '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toUpperCase()
      .replace(/[^A-Z0-9_]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 64);
    return /^[A-Z0-9_]{1,64}$/.test(cleaned) ? cleaned : '';
  };

  const sanitizeAttributeValues = (raw: unknown): string[] => {
    if (!Array.isArray(raw)) return [];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const item of raw) {
      const cleaned = sanitizeText(String(item ?? ''), 120);
      if (cleaned && !seen.has(cleaned)) {
        seen.add(cleaned);
        out.push(cleaned);
        if (out.length >= 100) break;
      }
    }
    return out;
  };

  // GET /attributes — Liste tous les attributs uniques du catalogue
  router.get('/attributes', staffAuthGuard, requirePermissions('attribute.read'), (_req: AuthenticatedRequest, res) => {
    const seen = new Map<string, AttributeDefinition>();
    for (const cat of dbStore.categories) {
      for (const attr of cat.attributes ?? []) {
        if (!seen.has(attr.key)) {
          seen.set(attr.key, { ...attr, active: attr.active !== false });
        }
      }
    }
    res.json({ attributes: Array.from(seen.values()) });
  });

  // POST /attributes — Ajouter un attribut à une ou plusieurs catégories
  router.post('/attributes', staffAuthGuard, requirePermissions('attribute.create'), (req: AuthenticatedRequest, res) => {
    const actor = req.staffUser!;
    const rawCategoryIds = Array.isArray(req.body?.categoryIds)
      ? req.body.categoryIds
      : req.body?.categoryId
      ? [req.body.categoryId]
      : [];
    const categoryIds = Array.from(
      new Set(
        rawCategoryIds
          .map((id: unknown) => sanitizeText(String(id ?? ''), 120))
          .filter(Boolean),
      ),
    ) as string[];
    const rawAttr = (req.body?.attribute ?? {}) as Partial<AttributeDefinition>;
    const key = normalizeAttributeKey(rawAttr.key);
    const label = sanitizeText(rawAttr.label ?? '', 150);

    if (categoryIds.length === 0 || !key || !label) {
      res.status(400).json({ error: 'Catégorie(s), code valide et nom requis.' });
      return;
    }

    const rawFieldType = rawAttr.fieldType ?? 'text';
    if (!VALID_ATTR_FIELD_TYPES.has(rawFieldType as NonNullable<AttributeDefinition['fieldType']>)) {
      res.status(400).json({ code: 'INVALID_FIELD_TYPE', error: 'Type d\'attribut invalide.' });
      return;
    }
    const fieldType = rawFieldType as NonNullable<AttributeDefinition['fieldType']>;

    const targetCategories = categoryIds
      .map((id) => dbStore.categories.find((c) => c.id === id))
      .filter((c): c is NonNullable<typeof c> => Boolean(c));

    if (targetCategories.length === 0) {
      res.status(404).json({ error: 'Catégorie introuvable.' });
      return;
    }

    const values = sanitizeAttributeValues(rawAttr.values);
    const unit = rawAttr.unit ? sanitizeText(rawAttr.unit, 30) : undefined;
    const groupId = rawAttr.groupId ? sanitizeText(rawAttr.groupId, 60) : undefined;
    const description = rawAttr.description ? sanitizeText(rawAttr.description, 400) : undefined;
    const placeholder = rawAttr.placeholder ? sanitizeText(rawAttr.placeholder, 160) : undefined;
    const defaultValue = rawAttr.defaultValue ? sanitizeText(rawAttr.defaultValue, 200) : undefined;
    const hasExplicitOrder = rawAttr.order !== undefined && Number.isFinite(Number(rawAttr.order));

    const updatedCategories: typeof targetCategories = [];
    const skippedCategoryIds: string[] = [];

    for (const cat of targetCategories) {
      if (cat.attributes?.some((a) => a.key === key)) {
        skippedCategoryIds.push(cat.id);
        continue;
      }
      const attrToAdd: AttributeDefinition = {
        key,
        label,
        fieldType,
        values: [...values],
        filterable: Boolean(rawAttr.filterable),
        required: Boolean(rawAttr.required),
        comparable: Boolean(rawAttr.comparable),
        variantAxis: Boolean(rawAttr.variantAxis),
        storeVisible: rawAttr.storeVisible !== false,
        active: rawAttr.active !== false,
        order: hasExplicitOrder ? Math.max(0, Math.round(Number(rawAttr.order))) : (cat.attributes?.length ?? 0) + 1,
        ...(unit ? { unit } : {}),
        ...(groupId ? { groupId } : {}),
        ...(description ? { description } : {}),
        ...(placeholder ? { placeholder } : {}),
        ...(defaultValue ? { defaultValue } : {}),
      };
      cat.attributes = [...(cat.attributes ?? []), attrToAdd];
      cat.version = (cat.version ?? 1) + 1;
      updatedCategories.push(cat);
      dbStore.addAudit({
        entityType: 'category',
        entityId: cat.id,
        action: 'attribute.add',
        actorId: actor.id,
        actorName: actor.name,
        storeId: null,
        summary: `Attribut "${attrToAdd.label}" ajouté à la catégorie ${cat.name}`,
      });
    }

    if (updatedCategories.length === 0) {
      res.status(409).json({
        code: 'ATTRIBUTE_ALREADY_LINKED',
        error: 'Cet attribut est déjà associé à la ou les catégories sélectionnées.',
      });
      return;
    }

    dbStore.save();
    res.status(201).json({
      category: updatedCategories[0],
      categories: updatedCategories,
      skippedCategoryIds,
    });
  });

  // DELETE /attributes/:categoryId/:key — Retirer un attribut d'une catégorie
  router.delete('/attributes/:categoryId/:key', staffAuthGuard, requirePermissions('attribute.delete'), (req: AuthenticatedRequest, res) => {
    const actor = req.staffUser!;
    const categoryId = req.params.categoryId;
    const key = req.params.key;
    const cat = dbStore.categories.find((c) => c.id === categoryId);
    if (!cat) {
      res.status(404).json({ error: 'Catégorie introuvable.' });
      return;
    }
    const attrIndex = cat.attributes?.findIndex((a) => a.key === key) ?? -1;
    if (attrIndex === -1) {
      res.status(404).json({ error: 'Attribut introuvable dans cette catégorie.' });
      return;
    }
    // Check if attribute is used by products
    const usedByProducts = dbStore.products.some((p) => p.categoryId === categoryId && p.attributes?.[key] !== undefined);
    if (usedByProducts) {
      res.status(409).json({ code: 'ATTRIBUTE_IN_USE', error: 'Cet attribut est utilisé par des produits. Désactivez-le ou archivez-le.' });
      return;
    }
    cat.attributes.splice(attrIndex, 1);
    cat.version = (cat.version ?? 1) + 1;
    dbStore.addAudit({
      entityType: 'category',
      entityId: cat.id,
      action: 'attribute.remove',
      actorId: actor.id,
      actorName: actor.name,
      storeId: null,
      summary: `Attribut "${key}" retiré de la catégorie ${cat.name}`,
    });
    dbStore.save();
    res.json({ ok: true });
  });

  // --- Attribute groups (TECH-ATTRIBUTE §36) ---
  router.get('/attribute-groups', staffAuthGuard, requirePermissions('attribute.read'), (_req: AuthenticatedRequest, res) => {
    // Derive groups from attributes that have a groupId
    const groups = new Map<string, { id: string; name: string; count: number }>();
    for (const cat of dbStore.categories) {
      for (const attr of cat.attributes ?? []) {
        if (attr.groupId) {
          const existing = groups.get(attr.groupId);
          if (existing) {
            existing.count++;
          } else {
            groups.set(attr.groupId, { id: attr.groupId, name: attr.groupId, count: 1 });
          }
        }
      }
    }
    res.json({ groups: Array.from(groups.values()) });
  });

  // --- Attribute options management (TECH-ATTRIBUTE §35) ---
  router.post('/attributes/:categoryId/:key/options', staffAuthGuard, requirePermissions('attribute.manage_values'), (req: AuthenticatedRequest, res) => {
    const actor = req.staffUser!;
    const cat = dbStore.categories.find((c) => c.id === req.params.categoryId);
    if (!cat) {
      res.status(404).json({ error: 'Catégorie introuvable.' });
      return;
    }
    const attr = cat.attributes?.find((a) => a.key === req.params.key);
    if (!attr) {
      res.status(404).json({ error: 'Attribut introuvable.' });
      return;
    }
    const value = sanitizeText(req.body?.value ?? '', 120);
    if (!value) {
      res.status(400).json({ error: 'Valeur requise.' });
      return;
    }
    if (attr.values?.includes(value)) {
      res.status(409).json({ code: 'ATTRIBUTE_OPTION_ALREADY_EXISTS', error: 'Cette valeur existe déjà.' });
      return;
    }
    if ((attr.values?.length ?? 0) >= 100) {
      res.status(400).json({ error: 'Nombre maximal de valeurs atteint (100).' });
      return;
    }
    attr.values = [...(attr.values ?? []), value];
    cat.version = (cat.version ?? 1) + 1;
    dbStore.addAudit({
      entityType: 'category',
      entityId: cat.id,
      action: 'attribute.option.add',
      actorId: actor.id,
      actorName: actor.name,
      storeId: null,
      summary: `Valeur "${value}" ajoutée à l'attribut ${attr.label}`,
    });
    dbStore.save();
    res.status(201).json({ category: cat });
  });

  router.delete('/attributes/:categoryId/:key/options/:optionCode', staffAuthGuard, requirePermissions('attribute.manage_values'), (req: AuthenticatedRequest, res) => {
    const actor = req.staffUser!;
    const cat = dbStore.categories.find((c) => c.id === req.params.categoryId);
    if (!cat) {
      res.status(404).json({ error: 'Catégorie introuvable.' });
      return;
    }
    const attr = cat.attributes?.find((a) => a.key === req.params.key);
    if (!attr) {
      res.status(404).json({ error: 'Attribut introuvable.' });
      return;
    }
    const optionCode = sanitizeText(req.params.optionCode ?? '', 120);
    const idx = attr.values?.findIndex((v) => v === optionCode) ?? -1;
    if (idx === -1) {
      res.status(404).json({ error: 'Valeur introuvable.' });
      return;
    }
    // Check if used by products
    const used = dbStore.products.some((p) => p.categoryId === cat.id && p.attributes?.[attr.key] === optionCode);
    if (used) {
      res.status(409).json({ code: 'ATTRIBUTE_OPTION_IN_USE', error: 'Cette valeur est utilisée par des produits.' });
      return;
    }
    attr.values.splice(idx, 1);
    cat.version = (cat.version ?? 1) + 1;
    dbStore.addAudit({
      entityType: 'category',
      entityId: cat.id,
      action: 'attribute.option.remove',
      actorId: actor.id,
      actorName: actor.name,
      storeId: null,
      summary: `Valeur "${optionCode}" retirée de l'attribut ${attr.label}`,
    });
    dbStore.save();
    res.json({ ok: true });
  });

  // --- Attribute update with version (TECH-ATTRIBUTE §32, §43) ---
  router.patch('/attributes/:categoryId/:key', staffAuthGuard, requirePermissions('attribute.update'), (req: AuthenticatedRequest, res) => {
    const actor = req.staffUser!;
    const cat = dbStore.categories.find((c) => c.id === req.params.categoryId);
    if (!cat) {
      res.status(404).json({ error: 'Catégorie introuvable.' });
      return;
    }
    const attr = cat.attributes?.find((a) => a.key === req.params.key);
    if (!attr) {
      res.status(404).json({ error: 'Attribut introuvable.' });
      return;
    }
    // Version check
    const clientVersion = req.body?.version;
    if (clientVersion !== undefined && clientVersion !== (cat.version ?? 1)) {
      res.status(409).json({
        code: 'ATTRIBUTE_VERSION_CONFLICT',
        error: 'L\'attribut a été modifié. Veuillez recharger.',
      });
      return;
    }
    const body = req.body ?? {};
    if (body.fieldType !== undefined) {
      if (!VALID_ATTR_FIELD_TYPES.has(body.fieldType as NonNullable<AttributeDefinition['fieldType']>)) {
        res.status(400).json({ code: 'INVALID_FIELD_TYPE', error: 'Type d\'attribut invalide.' });
        return;
      }
      attr.fieldType = body.fieldType as NonNullable<AttributeDefinition['fieldType']>;
    }
    if (body.label !== undefined) {
      const label = sanitizeText(body.label, 150);
      if (!label) {
        res.status(400).json({ error: 'Le nom de l\'attribut ne peut pas être vide.' });
        return;
      }
      attr.label = label;
    }
    if (body.values !== undefined) {
      attr.values = sanitizeAttributeValues(body.values);
    }
    if (body.filterable !== undefined) attr.filterable = Boolean(body.filterable);
    if (body.required !== undefined) attr.required = Boolean(body.required);
    if (body.variantAxis !== undefined) attr.variantAxis = Boolean(body.variantAxis);
    if (body.comparable !== undefined) attr.comparable = Boolean(body.comparable);
    if (body.storeVisible !== undefined) attr.storeVisible = Boolean(body.storeVisible);
    if (body.active !== undefined) attr.active = Boolean(body.active);
    if (body.order !== undefined && Number.isFinite(Number(body.order))) {
      attr.order = Math.max(0, Math.round(Number(body.order)));
    }
    if (body.unit !== undefined) {
      const unit = sanitizeText(String(body.unit ?? ''), 30);
      attr.unit = unit || undefined;
    }
    if (body.groupId !== undefined) {
      const groupId = sanitizeText(String(body.groupId ?? ''), 60);
      attr.groupId = groupId || undefined;
    }
    if (body.description !== undefined) {
      const description = sanitizeText(String(body.description ?? ''), 400);
      attr.description = description || undefined;
    }
    if (body.placeholder !== undefined) {
      const placeholder = sanitizeText(String(body.placeholder ?? ''), 160);
      attr.placeholder = placeholder || undefined;
    }
    if (body.defaultValue !== undefined) {
      const defaultValue = sanitizeText(String(body.defaultValue ?? ''), 200);
      attr.defaultValue = defaultValue || undefined;
    }
    cat.version = (cat.version ?? 1) + 1;
    dbStore.addAudit({
      entityType: 'category',
      entityId: cat.id,
      action: 'attribute.update',
      actorId: actor.id,
      actorName: actor.name,
      storeId: null,
      summary: `Attribut "${attr.label}" mis à jour`,
    });
    dbStore.save();
    res.json({ category: cat });
  });

  // --- Attribute duplicate (TECH-ATTRIBUTE §33) ---
  router.post('/attributes/:categoryId/:key/duplicate', staffAuthGuard, requirePermissions('attribute.create'), checkIdempotency, (req: AuthenticatedRequest, res) => {
    const actor = req.staffUser!;
    const cat = dbStore.categories.find((c) => c.id === req.params.categoryId);
    if (!cat) {
      res.status(404).json({ error: 'Catégorie introuvable.' });
      return;
    }
    const attr = cat.attributes?.find((a) => a.key === req.params.key);
    if (!attr) {
      res.status(404).json({ error: 'Attribut introuvable.' });
      return;
    }
    const newKey = normalizeAttributeKey(`${attr.key}_COPY_${Date.now().toString(36).toUpperCase()}`);
    const newAttr: AttributeDefinition = {
      ...attr,
      key: newKey,
      label: sanitizeText(`${attr.label} (copie)`, 150),
      values: [...(attr.values ?? [])],
      active: true,
    };
    cat.attributes = [...(cat.attributes ?? []), newAttr];
    cat.version = (cat.version ?? 1) + 1;
    dbStore.addAudit({
      entityType: 'category',
      entityId: cat.id,
      action: 'attribute.duplicate',
      actorId: actor.id,
      actorName: actor.name,
      storeId: null,
      summary: `Attribut "${attr.label}" dupliqué en "${newAttr.label}"`,
    });
    dbStore.save();
    res.status(201).json({ category: cat });
  });

  // --- Attribute activate/deactivate/archive (TECH-ATTRIBUTE §34) ---
  router.post('/attributes/:categoryId/:key/activate', staffAuthGuard, requirePermissions('attribute.activate'), (req: AuthenticatedRequest, res) => {
    const actor = req.staffUser!;
    const cat = dbStore.categories.find((c) => c.id === req.params.categoryId);
    if (!cat) { res.status(404).json({ error: 'Catégorie introuvable.' }); return; }
    const attr = cat.attributes?.find((a) => a.key === req.params.key);
    if (!attr) { res.status(404).json({ error: 'Attribut introuvable.' }); return; }
    attr.active = true;
    cat.version = (cat.version ?? 1) + 1;
    dbStore.addAudit({ entityType: 'category', entityId: cat.id, action: 'attribute.activate', actorId: actor.id, actorName: actor.name, storeId: null, summary: `Attribut "${attr.label}" activé` });
    dbStore.save();
    res.json({ category: cat });
  });

  router.post('/attributes/:categoryId/:key/deactivate', staffAuthGuard, requirePermissions('attribute.deactivate'), (req: AuthenticatedRequest, res) => {
    const actor = req.staffUser!;
    const cat = dbStore.categories.find((c) => c.id === req.params.categoryId);
    if (!cat) { res.status(404).json({ error: 'Catégorie introuvable.' }); return; }
    const attr = cat.attributes?.find((a) => a.key === req.params.key);
    if (!attr) { res.status(404).json({ error: 'Attribut introuvable.' }); return; }
    attr.active = false;
    cat.version = (cat.version ?? 1) + 1;
    dbStore.addAudit({ entityType: 'category', entityId: cat.id, action: 'attribute.deactivate', actorId: actor.id, actorName: actor.name, storeId: null, summary: `Attribut "${attr.label}" désactivé` });
    dbStore.save();
    res.json({ category: cat });
  });

  // --- Units endpoints (TECH-UNIT.md) ---

  // Unit families
  const UNIT_FAMILIES = [
    { code: 'WEIGHT', name: 'Poids', referenceUnit: 'KG' },
    { code: 'LENGTH', name: 'Longueur', referenceUnit: 'M' },
    { code: 'VOLUME', name: 'Volume', referenceUnit: 'L' },
    { code: 'DIGITAL_STORAGE', name: 'Stockage numérique', referenceUnit: 'GB' },
    { code: 'BANDWIDTH', name: 'Débit', referenceUnit: 'MBPS' },
    { code: 'POWER', name: 'Puissance', referenceUnit: 'WATT' },
    { code: 'DURATION', name: 'Durée', referenceUnit: 'HOUR' },
    { code: 'OTHER', name: 'Autre', referenceUnit: 'PIECE' },
  ];

  const UNITS = [
    // WEIGHT (reference: KG, factor 1)
    { code: 'KG', name: 'Kilogramme', symbol: 'kg', family: 'WEIGHT', factor: 1, isReference: true },
    { code: 'G', name: 'Gramme', symbol: 'g', family: 'WEIGHT', factor: 0.001, isReference: false },
    // LENGTH (reference: M, factor 1)
    { code: 'M', name: 'Mètre', symbol: 'm', family: 'LENGTH', factor: 1, isReference: true },
    { code: 'CM', name: 'Centimètre', symbol: 'cm', family: 'LENGTH', factor: 0.01, isReference: false },
    { code: 'MM', name: 'Millimètre', symbol: 'mm', family: 'LENGTH', factor: 0.001, isReference: false },
    // VOLUME (reference: L, factor 1)
    { code: 'L', name: 'Litre', symbol: 'L', family: 'VOLUME', factor: 1, isReference: true },
    { code: 'ML', name: 'Millilitre', symbol: 'mL', family: 'VOLUME', factor: 0.001, isReference: false },
    // DIGITAL_STORAGE (reference: GB, factor 1)
    { code: 'GB', name: 'Gigaoctet', symbol: 'Go', family: 'DIGITAL_STORAGE', factor: 1, isReference: true },
    { code: 'MB', name: 'Mégaoctet', symbol: 'Mo', family: 'DIGITAL_STORAGE', factor: 0.001, isReference: false },
    { code: 'TB', name: 'Téraoctet', symbol: 'To', family: 'DIGITAL_STORAGE', factor: 1000, isReference: false },
    // BANDWIDTH (reference: MBPS, factor 1)
    { code: 'MBPS', name: 'Mégabit par seconde', symbol: 'Mbps', family: 'BANDWIDTH', factor: 1, isReference: true },
    { code: 'GBPS', name: 'Gigabit par seconde', symbol: 'Gbps', family: 'BANDWIDTH', factor: 1000, isReference: false },
    // POWER (reference: WATT, factor 1)
    { code: 'WATT', name: 'Watt', symbol: 'W', family: 'POWER', factor: 1, isReference: true },
    { code: 'KW', name: 'Kilowatt', symbol: 'kW', family: 'POWER', factor: 1000, isReference: false },
    // DURATION (reference: HOUR, factor 1)
    { code: 'HOUR', name: 'Heure', symbol: 'h', family: 'DURATION', factor: 1, isReference: true },
    { code: 'DAY', name: 'Jour', symbol: 'j', family: 'DURATION', factor: 24, isReference: false },
    { code: 'MONTH', name: 'Mois', symbol: 'mois', family: 'DURATION', factor: 720, isReference: false },
    // OTHER
    { code: 'PIECE', name: 'Pièce', symbol: 'pc', family: 'OTHER', factor: 1, isReference: true },
  ];

  router.get('/unit-families', staffAuthGuard, requirePermissions('attribute.read'), (_req: AuthenticatedRequest, res) => {
    res.json({ families: UNIT_FAMILIES });
  });

  router.post('/unit-families', staffAuthGuard, requirePermissions('attribute.manage_units'), (req: AuthenticatedRequest, res) => {
    const code = req.body?.code as string;
    const name = req.body?.name as string;
    if (!code?.trim() || !name?.trim()) {
      res.status(400).json({ error: 'Code et nom requis.' });
      return;
    }
    if (UNIT_FAMILIES.some((f) => f.code === code.trim().toUpperCase())) {
      res.status(409).json({ error: 'Ce code famille existe déjà.' });
      return;
    }
    UNIT_FAMILIES.push({ code: code.trim().toUpperCase(), name: name.trim(), referenceUnit: '' });
    res.status(201).json({ family: UNIT_FAMILIES[UNIT_FAMILIES.length - 1] });
  });

  router.get('/units', staffAuthGuard, requirePermissions('attribute.read'), (req: AuthenticatedRequest, res) => {
    const family = req.query.family as string | undefined;
    const filtered = family ? UNITS.filter((u) => u.family === family) : UNITS;
    res.json({ units: filtered });
  });

  router.post('/units', staffAuthGuard, requirePermissions('attribute.manage_units'), (req: AuthenticatedRequest, res) => {
    const code = req.body?.code as string;
    const name = req.body?.name as string;
    const symbol = req.body?.symbol as string;
    const family = req.body?.family as string;
    const factor = Number(req.body?.factor ?? 1);
    if (!code?.trim() || !name?.trim() || !symbol?.trim() || !family?.trim()) {
      res.status(400).json({ error: 'Code, nom, symbole et famille requis.' });
      return;
    }
    if (!UNIT_FAMILIES.some((f) => f.code === family)) {
      res.status(400).json({ error: 'Famille introuvable.' });
      return;
    }
    if (UNITS.some((u) => u.code === code.trim().toUpperCase())) {
      res.status(409).json({ code: 'UNIT_CODE_ALREADY_EXISTS', error: 'Ce code unité existe déjà.' });
      return;
    }
    if (!Number.isFinite(factor) || factor <= 0) {
      res.status(400).json({ error: 'Facteur invalide (doit être > 0).' });
      return;
    }
    UNITS.push({
      code: code.trim().toUpperCase(),
      name: name.trim(),
      symbol: symbol.trim(),
      family,
      factor,
      isReference: Boolean(req.body?.isReference),
    });
    res.status(201).json({ unit: UNITS[UNITS.length - 1] });
  });

  router.patch('/units/:code', staffAuthGuard, requirePermissions('attribute.manage_units'), (req: AuthenticatedRequest, res) => {
    const unit = UNITS.find((u) => u.code === req.params.code);
    if (!unit) {
      res.status(404).json({ error: 'Unité introuvable.' });
      return;
    }
    const body = req.body ?? {};
    if (body.name) unit.name = String(body.name).trim().slice(0, 150);
    if (body.symbol) unit.symbol = String(body.symbol).trim().slice(0, 30);
    if (body.factor !== undefined) {
      const f = Number(body.factor);
      if (!Number.isFinite(f) || f <= 0) {
        res.status(400).json({ error: 'Facteur invalide.' });
        return;
      }
      unit.factor = f;
    }
    res.json({ unit });
  });

  router.patch('/units/:code/status', staffAuthGuard, requirePermissions('attribute.manage_units'), (req: AuthenticatedRequest, res) => {
    const unit = UNITS.find((u) => u.code === req.params.code);
    if (!unit) {
      res.status(404).json({ error: 'Unité introuvable.' });
      return;
    }
    // Status is implicit via isReference for now
    res.json({ unit });
  });

  router.post('/units/convert', staffAuthGuard, requirePermissions('attribute.read'), (req: AuthenticatedRequest, res) => {
    const value = Number(req.body?.value);
    const fromCode = req.body?.fromUnit as string;
    const toCode = req.body?.toUnit as string;
    if (!Number.isFinite(value) || !fromCode || !toCode) {
      res.status(400).json({ error: 'value, fromUnit et toUnit requis.' });
      return;
    }
    const from = UNITS.find((u) => u.code === fromCode);
    const to = UNITS.find((u) => u.code === toCode);
    if (!from || !to) {
      res.status(404).json({ error: 'Unité introuvable.' });
      return;
    }
    if (from.family !== to.family) {
      res.status(400).json({ code: 'UNIT_INCOMPATIBLE', error: 'Unités incompatibles (familles différentes).' });
      return;
    }
    // Convert via reference: value * from.factor / to.factor
    const result = (value * from.factor) / to.factor;
    res.json({
      sourceValue: value,
      sourceUnit: from.symbol,
      targetValue: Math.round(result * 1000) / 1000,
      targetUnit: to.symbol,
    });
  });

  // --- Brand endpoints (CDC-BRAND) ---
  router.get('/brands', staffAuthGuard, requirePermissions('catalog.brand.read'), (_req: AuthenticatedRequest, res) => {
    res.json({ brands: dbStore.listBrands(_req.staffUser!) });
  });

  router.post('/brands', staffAuthGuard, requirePermissions('catalog.brand.create'), (req: AuthenticatedRequest, res) => {
    const result = dbStore.createBrand(req.staffUser!, req.body ?? {});
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.status(201).json({ brand: result.brand });
  });

  router.patch('/brands/:id', staffAuthGuard, requirePermissions('catalog.brand.update'), (req: AuthenticatedRequest, res) => {
    const result = dbStore.updateBrand(req.staffUser!, String(req.params.id), req.body ?? {});
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ brand: result.brand });
  });

  router.patch('/brands/:id/status', staffAuthGuard, requirePermissions('catalog.brand.status'), (req: AuthenticatedRequest, res) => {
    const status = req.body?.status as 'ACTIVE' | 'INACTIVE' | 'ARCHIVED';
    if (!status || !['ACTIVE', 'INACTIVE', 'ARCHIVED'].includes(status)) {
      res.status(400).json({ error: 'Statut invalide.' });
      return;
    }
    const result = dbStore.setBrandStatus(req.staffUser!, String(req.params.id), status);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ brand: result.brand });
  });

  router.get('/brands/:id/products', staffAuthGuard, requirePermissions('catalog.brand.read'), (req: AuthenticatedRequest, res) => {
    const brand = dbStore.brands.find((b) => b.id === req.params.id);
    if (!brand) { res.status(404).json({ error: 'Marque introuvable.' }); return; }
    const products = dbStore.products.filter((p) => p.brand === brand.name);
    res.json({ products });
  });

  router.get('/brands/:id/categories', staffAuthGuard, requirePermissions('catalog.brand.read'), (req: AuthenticatedRequest, res) => {
    // Categories associated with this brand (via products)
    const brand = dbStore.brands.find((b) => b.id === req.params.id);
    if (!brand) { res.status(404).json({ error: 'Marque introuvable.' }); return; }
    const products = dbStore.products.filter((p) => p.brand === brand.name);
    const categoryIds = new Set(products.map((p) => p.categoryId));
    const categories = dbStore.categories.filter((c) => categoryIds.has(c.id));
    res.json({ categories });
  });

  router.get('/brands/:id/usage', staffAuthGuard, requirePermissions('catalog.brand.read'), (req: AuthenticatedRequest, res) => {
    const brand = dbStore.brands.find((b) => b.id === req.params.id);
    if (!brand) { res.status(404).json({ error: 'Marque introuvable.' }); return; }
    const productCount = dbStore.products.filter((p) => p.brand === brand.name).length;
    res.json({ productCount, categoryCount: 0, rangeCount: 0 });
  });

  router.get('/brands/:id/history', staffAuthGuard, requirePermissions('catalog.brand.audit'), (req: AuthenticatedRequest, res) => {
    const logs = dbStore.auditLogs.filter((l) => l.entityType === 'brand' && l.entityId === req.params.id);
    res.json({ history: logs });
  });

  // --- Range/Collection endpoints (CDC-RANGE) ---
  router.get('/ranges', staffAuthGuard, requirePermissions('catalog.range.read'), (_req: AuthenticatedRequest, res) => {
    res.json({ ranges: dbStore.listRanges(_req.staffUser!) });
  });

  router.get('/brands/:brandId/ranges', staffAuthGuard, requirePermissions('catalog.range.read'), (req: AuthenticatedRequest, res) => {
    const ranges = dbStore.ranges.filter((r) => r.brandId === req.params.brandId);
    res.json({ ranges });
  });

  router.post('/ranges', staffAuthGuard, requirePermissions('catalog.range.create'), (req: AuthenticatedRequest, res) => {
    const result = dbStore.createRange(req.staffUser!, req.body ?? {});
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.status(201).json({ range: result.range });
  });

  router.patch('/ranges/:id', staffAuthGuard, requirePermissions('catalog.range.update'), (req: AuthenticatedRequest, res) => {
    const result = dbStore.updateRange(req.staffUser!, String(req.params.id), req.body ?? {});
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ range: result.range });
  });

  router.patch('/ranges/:id/status', staffAuthGuard, requirePermissions('catalog.range.status'), (req: AuthenticatedRequest, res) => {
    const status = req.body?.status as 'ACTIVE' | 'INACTIVE' | 'ARCHIVED';
    if (!status || !['ACTIVE', 'INACTIVE', 'ARCHIVED'].includes(status)) {
      res.status(400).json({ error: 'Statut invalide.' });
      return;
    }
    const result = dbStore.setRangeStatus(req.staffUser!, String(req.params.id), status);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ range: result.range });
  });

  router.get('/ranges/:id/products', staffAuthGuard, requirePermissions('catalog.range.read'), (req: AuthenticatedRequest, res) => {
    const range = dbStore.ranges.find((r) => r.id === req.params.id);
    if (!range) { res.status(404).json({ error: 'Gamme introuvable.' }); return; }
    const products = dbStore.products.filter((p) => (p as any).rangeId === range.id);
    res.json({ products });
  });

  router.get('/ranges/:id/history', staffAuthGuard, requirePermissions('catalog.range.audit'), (req: AuthenticatedRequest, res) => {
    const logs = dbStore.auditLogs.filter((l) => l.entityType === 'range' && l.entityId === req.params.id);
    res.json({ history: logs });
  });

  // --- Catalog Settings endpoints (CDC-CATALOG-SETTINGS) ---
  router.get('/catalog/settings', staffAuthGuard, requirePermissions('catalog.settings.read'), (_req: AuthenticatedRequest, res) => {
    dbStore.seedCatalogSettings();
    res.json({ settings: dbStore.getCatalogSettings(_req.staffUser!) });
  });

  router.get('/catalog/settings/:key', staffAuthGuard, requirePermissions('catalog.settings.read'), (req: AuthenticatedRequest, res) => {
    dbStore.seedCatalogSettings();
    const setting = dbStore.getCatalogSetting(req.params.key);
    if (!setting) { res.status(404).json({ error: 'Paramètre introuvable.' }); return; }
    res.json({ setting });
  });

  router.patch('/catalog/settings/:key', staffAuthGuard, requirePermissions('catalog.settings.update'), (req: AuthenticatedRequest, res) => {
    const result = dbStore.setCatalogSetting(req.staffUser!, req.params.key, req.body?.value);
    if (!result.ok) {
      res.status(403).json({ error: result.error });
      return;
    }
    res.json({ setting: result.setting });
  });

  router.post('/catalog/settings/:key/reset', staffAuthGuard, requirePermissions('catalog.settings.update'), (req: AuthenticatedRequest, res) => {
    const result = dbStore.resetCatalogSetting(req.staffUser!, req.params.key);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ setting: result.setting });
  });

  router.get('/catalog/settings/history', staffAuthGuard, requirePermissions('catalog.settings.audit'), (_req: AuthenticatedRequest, res) => {
    const logs = dbStore.auditLogs.filter((l) => l.action.startsWith('setting.'));
    res.json({ history: logs });
  });

  // --- Import/Export endpoints (TECH-CATALOG-IMPORT-EXPORT) ---
  router.get('/catalog/imports', staffAuthGuard, requirePermissions('catalog.import.read'), (_req: AuthenticatedRequest, res) => {
    res.json({ jobs: dbStore.listImportJobs() });
  });

  router.post('/catalog/imports', staffAuthGuard, requirePermissions('catalog.import.create'), (req: AuthenticatedRequest, res) => {
    const job = dbStore.createImportJob(req.staffUser!, {
      entityType: req.body?.entityType ?? 'PRODUCT',
      fileName: req.body?.fileName,
      dryRun: req.body?.dryRun ?? true,
    });
    res.status(201).json({ job });
  });

  router.get('/catalog/imports/:id', staffAuthGuard, requirePermissions('catalog.import.read'), (req: AuthenticatedRequest, res) => {
    const job = dbStore.getImportJob(req.params.id);
    if (!job) { res.status(404).json({ error: 'Job introuvable.' }); return; }
    res.json({ job });
  });

  router.patch('/catalog/imports/:id', staffAuthGuard, requirePermissions('catalog.import.execute'), (req: AuthenticatedRequest, res) => {
    const result = dbStore.updateImportJob(req.params.id, req.body ?? {});
    if (!result.ok) { res.status(400).json({ error: result.error }); return; }
    res.json({ job: result.job });
  });

  router.get('/catalog/exports', staffAuthGuard, requirePermissions('catalog.export.read'), (_req: AuthenticatedRequest, res) => {
    res.json({ jobs: dbStore.listExportJobs() });
  });

  router.post('/catalog/exports', staffAuthGuard, requirePermissions('catalog.export.create'), (req: AuthenticatedRequest, res) => {
    const job = dbStore.createExportJob(req.staffUser!, {
      entityType: req.body?.entityType ?? 'PRODUCT',
      format: req.body?.format ?? 'CSV',
    });
    res.status(201).json({ job });
  });

  router.get('/catalog/exports/:id', staffAuthGuard, requirePermissions('catalog.export.read'), (req: AuthenticatedRequest, res) => {
    const job = dbStore.getExportJob(req.params.id);
    if (!job) { res.status(404).json({ error: 'Job introuvable.' }); return; }
    res.json({ job });
  });

  // --- Sales Channels endpoints (CDC_CANAUX_VENTE) ---
  router.get('/sales/channels', staffAuthGuard, requirePermissions('sales_channel.read'), (_req: AuthenticatedRequest, res) => {
    dbStore.seedSalesChannels();
    res.json({ channels: dbStore.listSalesChannels(_req.staffUser!) });
  });

  router.post('/sales/channels', staffAuthGuard, requirePermissions('sales_channel.create'), (req: AuthenticatedRequest, res) => {
    const result = dbStore.createSalesChannel(req.staffUser!, req.body ?? {});
    if (!result.ok) { res.status(400).json({ error: result.error }); return; }
    res.status(201).json({ channel: result.channel });
  });

  router.get('/sales/channels/:id', staffAuthGuard, requirePermissions('sales_channel.read'), (req: AuthenticatedRequest, res) => {
    const channel = dbStore.getSalesChannel(req.params.id);
    if (!channel) { res.status(404).json({ error: 'Canal introuvable.' }); return; }
    res.json({ channel });
  });

  router.patch('/sales/channels/:id', staffAuthGuard, requirePermissions('sales_channel.update'), (req: AuthenticatedRequest, res) => {
    const result = dbStore.updateSalesChannel(req.staffUser!, req.params.id, req.body ?? {});
    if (!result.ok) { res.status(400).json({ error: result.error }); return; }
    res.json({ channel: result.channel });
  });

  router.post('/sales/channels/:id/activate', staffAuthGuard, requirePermissions('sales_channel.activate'), (req: AuthenticatedRequest, res) => {
    const result = dbStore.setSalesChannelStatus(req.staffUser!, req.params.id, 'ACTIVE');
    if (!result.ok) { res.status(400).json({ error: result.error }); return; }
    res.json({ channel: result.channel });
  });

  router.post('/sales/channels/:id/suspend', staffAuthGuard, requirePermissions('sales_channel.suspend'), (req: AuthenticatedRequest, res) => {
    const result = dbStore.setSalesChannelStatus(req.staffUser!, req.params.id, 'SUSPENDED');
    if (!result.ok) { res.status(400).json({ error: result.error }); return; }
    res.json({ channel: result.channel });
  });

  router.post('/sales/channels/:id/archive', staffAuthGuard, requirePermissions('sales_channel.archive'), (req: AuthenticatedRequest, res) => {
    const result = dbStore.setSalesChannelStatus(req.staffUser!, req.params.id, 'ARCHIVED');
    if (!result.ok) { res.status(400).json({ error: result.error }); return; }
    res.json({ channel: result.channel });
  });

  router.get('/sales/channels/:id/boutiques', staffAuthGuard, requirePermissions('sales_channel.boutique.read'), (req: AuthenticatedRequest, res) => {
    const associations = dbStore.listBoutiqueSalesChannels(req.staffUser!).filter((b) => b.channelId === req.params.id);
    res.json({ associations });
  });

  router.post('/sales/channels/:id/boutiques', staffAuthGuard, requirePermissions('sales_channel.boutique.manage'), (req: AuthenticatedRequest, res) => {
    const result = dbStore.attachBoutiqueChannel(req.staffUser!, String(req.body?.boutiqueId ?? ''), req.params.id);
    if (!result.ok) { res.status(400).json({ error: result.error }); return; }
    res.status(201).json({ association: result.association });
  });

  router.delete('/sales/channels/:id/boutiques/:boutiqueId', staffAuthGuard, requirePermissions('sales_channel.boutique.manage'), (req: AuthenticatedRequest, res) => {
    const result = dbStore.detachBoutiqueChannel(req.staffUser!, req.params.boutiqueId, req.params.id);
    if (!result.ok) { res.status(400).json({ error: result.error }); return; }
    res.json({ ok: true });
  });

  // --- Exploitants endpoints (CDC_M02) ---
  router.get('/exploitants', staffAuthGuard, requirePermissions('exploitant.read'), (_req: AuthenticatedRequest, res) => {
    res.json({ exploitants: dbStore.listExploitants(_req.staffUser!) });
  });

  router.post('/exploitants', staffAuthGuard, requirePermissions('exploitant.create'), (req: AuthenticatedRequest, res) => {
    const result = dbStore.createExploitant(req.staffUser!, req.body ?? {});
    if (!result.ok) { res.status(400).json({ error: result.error }); return; }
    res.status(201).json({ exploitant: result.exploitant });
  });

  router.get('/exploitants/:id', staffAuthGuard, requirePermissions('exploitant.read'), (req: AuthenticatedRequest, res) => {
    const exploitant = dbStore.getExploitant(req.params.id);
    if (!exploitant) { res.status(404).json({ error: 'Exploitant introuvable.' }); return; }
    const documents = dbStore.listExploitantDocuments(req.params.id);
    res.json({ exploitant, documents });
  });

  router.patch('/exploitants/:id', staffAuthGuard, requirePermissions('exploitant.update'), (req: AuthenticatedRequest, res) => {
    const result = dbStore.updateExploitant(req.staffUser!, req.params.id, req.body ?? {});
    if (!result.ok) { res.status(400).json({ error: result.error }); return; }
    res.json({ exploitant: result.exploitant });
  });

  router.post('/exploitants/:id/verify', staffAuthGuard, requirePermissions('exploitant.verify'), (req: AuthenticatedRequest, res) => {
    const result = dbStore.setExploitantStatus(req.staffUser!, req.params.id, 'VERIFIED');
    if (!result.ok) { res.status(400).json({ error: result.error }); return; }
    res.json({ exploitant: result.exploitant });
  });

  router.post('/exploitants/:id/archive', staffAuthGuard, requirePermissions('exploitant.archive'), (req: AuthenticatedRequest, res) => {
    const result = dbStore.setExploitantStatus(req.staffUser!, req.params.id, 'ARCHIVED');
    if (!result.ok) { res.status(400).json({ error: result.error }); return; }
    res.json({ exploitant: result.exploitant });
  });

  // M02 — Décision de conformité motivée (VERIFIED / REJECTED / PENDING)
  router.post('/exploitants/:id/decision', staffAuthGuard, requirePermissions('exploitant.verify'), (req: AuthenticatedRequest, res) => {
    const status = String(req.body?.status ?? '');
    const motif = sanitizeText(req.body?.motif ?? '', 400);
    if (!['VERIFIED', 'REJECTED', 'PENDING'].includes(status)) {
      res.status(400).json({ error: 'Statut de décision invalide.' });
      return;
    }
    if (status !== 'VERIFIED' && !motif) {
      res.status(400).json({ error: 'Motif requis pour cette décision.' });
      return;
    }
    const result = dbStore.setExploitantStatus(req.staffUser!, req.params.id, status as 'VERIFIED' | 'REJECTED' | 'PENDING');
    if (!result.ok) { res.status(400).json({ error: result.error }); return; }
    dbStore.addAudit({
      entityType: 'exploitant',
      entityId: req.params.id,
      action: `exploitant.decision.${status.toLowerCase()}`,
      actorId: req.staffUser!.id,
      actorName: req.staffUser!.name,
      storeId: null,
      summary: `Décision conformité ${status}${motif ? ` — motif: ${motif}` : ''}`,
    });
    dbStore.save();
    res.json({ exploitant: result.exploitant });
  });

  router.post('/exploitants/:id/documents', staffAuthGuard, requirePermissions('exploitant.document.write'), (req: AuthenticatedRequest, res) => {
    const result = dbStore.addExploitantDocument(req.staffUser!, req.params.id, req.body ?? {});
    if (!result.ok) { res.status(400).json({ error: result.error }); return; }
    res.status(201).json({ document: result.document });
  });

  router.get('/exploitants/:id/documents', staffAuthGuard, requirePermissions('exploitant.document.read'), (req: AuthenticatedRequest, res) => {
    res.json({ documents: dbStore.listExploitantDocuments(req.params.id) });
  });

  // M00 — Memberships / contextes
  router.post('/memberships', staffAuthGuard, requirePermissions('membership.create'), (req: AuthenticatedRequest, res) => {
    const result = dbStore.createMembership(req.staffUser!, req.body ?? {});
    if (!result.ok) { res.status(400).json({ error: result.error }); return; }
    res.status(201).json({ membership: result.membership });
  });

  router.get('/memberships', staffAuthGuard, requirePermissions('membership.read'), (req: AuthenticatedRequest, res) => {
    const userId = typeof req.query.userId === 'string' ? req.query.userId : req.staffUser!.id;
    res.json({ memberships: dbStore.listMemberships(userId) });
  });

  router.get('/memberships/:id', staffAuthGuard, requirePermissions('membership.read'), (req: AuthenticatedRequest, res) => {
    const membership = dbStore.getMembership(req.params.id);
    if (!membership) { res.status(404).json({ error: 'Affectation introuvable.' }); return; }
    res.json({ membership });
  });

  router.patch('/memberships/:id/status', staffAuthGuard, requirePermissions('membership.update'), (req: AuthenticatedRequest, res) => {
    const status = req.body?.status;
    if (!['INVITED', 'ACTIVE', 'SUSPENDED', 'REVOKED'].includes(status)) {
      res.status(400).json({ error: 'Statut invalide.' });
      return;
    }
    const result = dbStore.updateMembershipStatus(req.staffUser!, req.params.id, status);
    if (!result.ok) { res.status(400).json({ error: result.error }); return; }
    res.json({ membership: result.membership });
  });

  router.post('/memberships/:id/revoke', staffAuthGuard, requirePermissions('membership.revoke'), (req: AuthenticatedRequest, res) => {
    const result = dbStore.updateMembershipStatus(req.staffUser!, req.params.id, 'REVOKED');
    if (!result.ok) { res.status(400).json({ error: result.error }); return; }
    res.json({ membership: result.membership });
  });

  // M00 — Contextes autorisés (self)
  router.get('/me/contexts', staffAuthGuard, (req: AuthenticatedRequest, res) => {
    res.json({ items: dbStore.resolveContexts(req.staffUser!.id) });
  });

  // M00 — Validation du contexte actif (revalidation serveur)
  router.post('/me/context', staffAuthGuard, (req: AuthenticatedRequest, res) => {
    const contextId = sanitizeText(req.body?.contextId ?? '', 64);
    if (!contextId) {
      res.status(400).json({ code: 'CONTEXT_REQUIRED', message: 'Contexte requis.', requestId: req.headers['x-request-id'] ?? 'req_local' });
      return;
    }
    const ctx = dbStore.resolveContexts(req.staffUser!.id).find((c) => c.contextId === contextId);
    if (!ctx) {
      res.status(403).json({ code: 'CONTEXT_FORBIDDEN', message: 'Accès indisponible pour ce contexte.', requestId: req.headers['x-request-id'] ?? 'req_local' });
      return;
    }
    if (!ctx.available) {
      res.status(403).json({ code: 'CONTEXT_FORBIDDEN', message: 'Accès indisponible pour ce contexte.', reason: ctx.reason, requestId: req.headers['x-request-id'] ?? 'req_local' });
      return;
    }
    res.json({
      context: ctx,
      permissionVersion: dbStore.catalogVersion,
      mode: 'NORMAL',
    });
    dbStore.addAudit({
      entityType: 'user',
      entityId: req.staffUser!.id,
      action: 'context.changed',
      actorId: req.staffUser!.id,
      actorName: req.staffUser!.name,
      storeId: ctx.boutique?.id ?? null,
      summary: `Changement de contexte ${ctx.organization.name}${ctx.boutique ? ` / ${ctx.boutique.name}` : ''}`,
    });
  });

  // M00 — Sessions (self)
  router.get('/me/sessions', staffAuthGuard, (req: AuthenticatedRequest, res) => {
    res.json({ items: dbStore.listStaffSessions(req.staffUser!.id) });
  });

  router.delete('/me/sessions/:id', staffAuthGuard, (req: AuthenticatedRequest, res) => {
    const result = dbStore.revokeOwnSession(req.staffUser!.id, req.params.id);
    if (!result.ok) { res.status(404).json({ error: result.error }); return; }
    dbStore.addAudit({
      entityType: 'user',
      entityId: req.staffUser!.id,
      action: 'session.revoked',
      actorId: req.staffUser!.id,
      actorName: req.staffUser!.name,
      storeId: null,
      summary: `Révocation session ${req.params.id}`,
    });
    res.json({ ok: true });
  });

  router.post('/me/sessions/revoke-others', staffAuthGuard, (req: AuthenticatedRequest, res) => {
    const cookies = parseCookies(req.headers.cookie);
    const currentToken = req.headers.authorization?.startsWith('Bearer ')
      ? req.headers.authorization.slice(7).trim()
      : cookies.tb_session;
    const payload = currentToken ? verifySessionToken(currentToken) : null;
    const revoked = dbStore.revokeAllStaffSessions(req.staffUser!.id, payload?.sessionId);
    res.json({ ok: true, revoked });
  });

  // M00 — Préférences (non financières)
  router.get('/me/preferences', staffAuthGuard, (req: AuthenticatedRequest, res) => {
    res.json({ preferences: dbStore.getPreferences(req.staffUser!.id) });
  });

  router.patch('/me/preferences', staffAuthGuard, (req: AuthenticatedRequest, res) => {
    const patch = req.body && typeof req.body === 'object' ? req.body : {};
    res.json({ preferences: dbStore.updatePreferences(req.staffUser!.id, patch) });
  });

  // M00 — Profil (mise à jour minimale, rôles/permissions non éditables)
  router.patch('/me/profile', staffAuthGuard, (req: AuthenticatedRequest, res) => {
    const displayName = sanitizeText(req.body?.displayName ?? '', 120);
    if (!displayName) {
      res.status(400).json({ error: 'Nom affiché requis.' });
      return;
    }
    dbStore.updatePreferences(req.staffUser!.id, { displayName });
    res.json({ ok: true, displayName });
  });

  // M06 — RBAC : rôles réels + titulaires (lecture)
  router.get('/access/roles', staffAuthGuard, requirePermissions('users.manage'), (_req, res) => {
    const roles = Object.keys(ROLE_PERMISSIONS).map((key) => {
      const holders = dbStore.staffUsers.filter((u) => u.active && u.role === key);
      return {
        key,
        permissions: ROLE_PERMISSIONS[key as keyof typeof ROLE_PERMISSIONS] ?? [],
        holders: holders.length,
        storeIds: Array.from(new Set(holders.flatMap((h) => h.storeIds))),
      };
    });
    res.json({ roles });
  });

  // M06 — Simulation d'accès (non mutante, auditée)
  router.post('/access/simulate', staffAuthGuard, requirePermissions('users.manage'), (req: AuthenticatedRequest, res) => {
    const role = sanitizeText(req.body?.role ?? '', 40);
    const permission = sanitizeText(req.body?.permission ?? '', 80);
    const motif = sanitizeText(req.body?.motif ?? '', 400);
    const action = req.body?.action === 'revoke' ? 'revoke' : 'grant';
    if (!role || !permission || !motif) {
      res.status(400).json({ error: 'Rôle, permission et motif requis.' });
      return;
    }
    dbStore.addAudit({
      entityType: 'user',
      entityId: req.staffUser!.id,
      action: `access.simulate.${action}`,
      actorId: req.staffUser!.id,
      actorName: req.staffUser!.name,
      storeId: null,
      summary: `Simulation ${action} ${role} · ${permission} — motif: ${motif}`,
    });
    dbStore.save();
    res.json({ ok: true, simulated: true, role, permission, action });
  });

  // M06 — Journal d'audit RBAC récent
  router.get('/access/audit', staffAuthGuard, requirePermissions('users.manage'), (_req, res) => {
    const events = dbStore.auditLogs
      .filter((e) => e.action.startsWith('access.simulate') || e.action.startsWith('access.'))
      .slice(-20)
      .reverse()
      .map((e) => ({ id: e.id, action: e.action, summary: e.summary, createdAt: e.createdAt }));
    res.json({ events });
  });

  // M06 — Délégations temporaires
  router.get('/access/delegations', staffAuthGuard, requirePermissions('users.manage'), (_req, res) => {
    res.json({ delegations: dbStore.listDelegations() });
  });

  router.post('/access/delegations', staffAuthGuard, requirePermissions('users.manage'), (req: AuthenticatedRequest, res) => {
    const result = dbStore.createDelegation(req.staffUser!, {
      boutiqueId: String(req.body?.boutiqueId ?? ''),
      granteeId: String(req.body?.granteeId ?? ''),
      permissions: Array.isArray(req.body?.permissions) ? req.body.permissions.map(String) : [],
      endsAt: String(req.body?.endsAt ?? ''),
      reason: String(req.body?.reason ?? ''),
    });
    if (!result.ok) { res.status(400).json({ error: result.error }); return; }
    res.status(201).json({ delegation: result.delegation });
  });

  router.post('/access/delegations/:id/revoke', staffAuthGuard, requirePermissions('users.manage'), (req: AuthenticatedRequest, res) => {
    const result = dbStore.revokeDelegation(req.staffUser!, String(req.params.id));
    if (!result.ok) { res.status(400).json({ error: result.error }); return; }
    res.json({ ok: true });
  });

  // M06 — Mes droits effectifs
  router.get('/access/me/effective', staffAuthGuard, (req: AuthenticatedRequest, res) => {
    res.json(dbStore.myAccess(req.staffUser!.id));
  });

  // M00 — Médias sécurisés (admin upload, client download sur paiement)
  router.post('/media', staffAuthGuard, requirePermissions('media.manage'), async (req: AuthenticatedRequest, res) => {
    const result = await dbStore.addMediaAsset(req.staffUser!, {
      storeId: String(req.body?.storeId ?? ''),
      productId: req.body?.productId ? String(req.body.productId) : undefined,
      type: (['VIDEO', 'PDF', 'FORMATION'].includes(String(req.body?.type)) ? String(req.body.type) : 'PDF') as 'VIDEO' | 'PDF' | 'FORMATION',
      title: String(req.body?.title ?? ''),
      fileName: String(req.body?.fileName ?? 'fichier'),
      mimeType: String(req.body?.mimeType ?? 'application/octet-stream'),
      contentBase64: String(req.body?.contentBase64 ?? ''),
      requiresPayment: req.body?.requiresPayment !== false,
    });
    if (!result.ok) { res.status(400).json({ error: result.error }); return; }
    res.status(201).json({ asset: result.asset });
  });

  router.get('/media', staffAuthGuard, requirePermissions('media.manage'), (req: AuthenticatedRequest, res) => {
    const storeId = typeof req.query.storeId === 'string' ? req.query.storeId : undefined;
    res.json({ assets: dbStore.listMediaAssets(storeId) });
  });

  router.delete('/media/:id', staffAuthGuard, requirePermissions('media.manage'), (req: AuthenticatedRequest, res) => {
    const result = dbStore.deleteMediaAsset(req.staffUser!, String(req.params.id));
    if (!result.ok) { res.status(400).json({ error: result.error }); return; }
    res.json({ ok: true });
  });

  // M03 — Administration des contenus numériques (bibliothèque)
  router.post('/boutiques/:boutiqueId/digital-assets', staffAuthGuard, requirePermissions('media.manage'), (req: AuthenticatedRequest, res) => {
    const r = dbStore.addDigitalAsset(req.staffUser!, {
      boutiqueId: String(req.params.boutiqueId),
      productId: String(req.body?.productId ?? ''),
      title: String(req.body?.title ?? ''),
      type: (['PDF', 'VIDEO', 'AUDIO', 'ZIP', 'FORMATION'].includes(String(req.body?.type)) ? String(req.body.type) : 'PDF') as 'PDF',
      fileName: String(req.body?.fileName ?? 'fichier'),
      mimeType: String(req.body?.mimeType ?? 'application/octet-stream'),
      contentBase64: String(req.body?.contentBase64 ?? ''),
    });
    if (!r.ok) { res.status(400).json({ error: r.error }); return; }
    const { contentBase64: _o, ...meta } = r.asset;
    res.status(201).json({ asset: meta });
  });

  router.get('/boutiques/:boutiqueId/digital-assets', staffAuthGuard, requirePermissions('media.manage'), (req: AuthenticatedRequest, res) => {
    const storeId = req.staffUser!.role === 'SUPERADMIN' ? String(req.params.boutiqueId) : req.staffUser!.storeIds[0];
    res.json({ assets: dbStore.listDigitalAssets(storeId) });
  });

  // M13 — Paiements (revue staff : caisse ou admin boutique → confirmation)
  router.get('/payments', staffAuthGuard, requirePermissions('payment.verify'), (req: AuthenticatedRequest, res) => {
    const storeScope = req.staffUser!.role === 'SUPERADMIN' ? undefined : req.staffUser!.storeIds;
    res.json({ payments: dbStore.listPaymentRequests(storeScope) });
  });

  router.post('/payments/:id/confirm', staffAuthGuard, requirePermissions('payment.verify'), (req: AuthenticatedRequest, res) => {
    const r = dbStore.confirmManualPaymentRequest(req.staffUser!, String(req.params.id));
    if (!r.ok) { res.status(400).json({ error: r.error }); return; }
    res.json({ payment: r.payment, order: r.order });
  });

  router.post('/payments/:id/verify', staffAuthGuard, requirePermissions('payment.verify'), (req: AuthenticatedRequest, res) => {
    const r = dbStore.verifyPaymentByCashier(req.staffUser!, String(req.params.id));
    if (!r.ok) { res.status(400).json({ error: r.error }); return; }
    res.json({ payment: r.payment });
  });

  router.post('/payments/:id/approve', staffAuthGuard, requirePermissions('payment.approve'), (req: AuthenticatedRequest, res) => {
    const r = dbStore.approvePaymentByAdmin(req.staffUser!, String(req.params.id));
    if (!r.ok) { res.status(400).json({ error: r.error }); return; }
    res.json({ payment: r.payment });
  });

  router.post('/payments/:id/owner-approve', staffAuthGuard, requirePermissions('payment.owner.approve'), (req: AuthenticatedRequest, res) => {
    const r = dbStore.approvePaymentByOwner(req.staffUser!, String(req.params.id));
    if (!r.ok) { res.status(400).json({ error: r.error }); return; }
    res.json({ payment: r.payment });
  });

  router.post('/payments/:id/reject', staffAuthGuard, requirePermissions('payment.verify'), (req: AuthenticatedRequest, res) => {
    const r = dbStore.rejectPayment(req.staffUser!, String(req.params.id), String(req.body?.reason ?? ''));
    if (!r.ok) { res.status(400).json({ error: r.error }); return; }
    res.json({ payment: r.payment });
  });

  // M14 — Livraison (staff)
  router.get('/deliveries', staffAuthGuard, requirePermissions('delivery.view'), (req: AuthenticatedRequest, res) => {
    const storeId = req.staffUser!.role === 'SUPERADMIN' ? undefined : req.staffUser!.storeIds[0];
    res.json({ deliveries: dbStore.listDeliveries(storeId) });
  });

  router.post('/deliveries', staffAuthGuard, requirePermissions('delivery.update'), (req: AuthenticatedRequest, res) => {
    const r = dbStore.createDelivery(req.staffUser!, { orderId: String(req.body?.orderId ?? ''), livreurId: String(req.body?.livreurId ?? '') });
    if (!r.ok) { res.status(400).json({ error: r.error }); return; }
    res.status(201).json({ delivery: r.delivery });
  });

  router.post('/deliveries/:id/location', staffAuthGuard, requirePermissions('delivery.update'), (req: AuthenticatedRequest, res) => {
    const r = dbStore.updateDeliveryLocation(req.staffUser!, String(req.params.id), Number(req.body?.lat ?? 0), Number(req.body?.lng ?? 0), req.body?.etaMinutes != null ? Number(req.body.etaMinutes) : undefined);
    if (!r.ok) { res.status(400).json({ error: r.error }); return; }
    res.json({ delivery: r.delivery });
  });

  router.post('/deliveries/:id/status', staffAuthGuard, requirePermissions('delivery.update'), (req: AuthenticatedRequest, res) => {
    const r = dbStore.setDeliveryStatus(req.staffUser!, String(req.params.id), String(req.body?.status) as 'PENDING');
    if (!r.ok) { res.status(400).json({ error: r.error }); return; }
    res.json({ delivery: r.delivery });
  });

  // M01/M03 — Auto-service boutique : infos + moyens de paiement (admin ou superadmin)
  router.get('/boutiques/:boutiqueId/info', staffAuthGuard, (req: AuthenticatedRequest, res) => {
    const storeId = req.staffUser!.role === 'SUPERADMIN' ? String(req.params.boutiqueId) : req.staffUser!.storeIds[0];
    const store = dbStore.getBoutique(storeId);
    if (!store) { res.status(404).json({ error: 'Boutique introuvable.' }); return; }
    res.json({ store, methods: dbStore.listPaymentMethods(storeId) });
  });

  router.patch('/boutiques/:boutiqueId/info', staffAuthGuard, (req: AuthenticatedRequest, res) => {
    const r = dbStore.updateStoreInfo(req.staffUser!, String(req.params.boutiqueId), req.body ?? {});
    if (!r.ok) { res.status(400).json({ error: r.error }); return; }
    res.json({ store: r.store });
  });

  router.get('/boutiques/:boutiqueId/payment-methods', staffAuthGuard, (req: AuthenticatedRequest, res) => {
    const storeId = req.staffUser!.role === 'SUPERADMIN' ? String(req.params.boutiqueId) : req.staffUser!.storeIds[0];
    if (!storeId) { res.status(403).json({ error: 'Accès refusé.' }); return; }
    res.json({ methods: dbStore.listPaymentMethods(storeId) });
  });

  router.post('/boutiques/:boutiqueId/payment-methods', staffAuthGuard, (req: AuthenticatedRequest, res) => {
    const method = String(req.body?.method ?? 'mobile_money');
    if (!['cash', 'card', 'mobile_money', 'credit'].includes(method)) {
      res.status(400).json({ error: 'Méthode invalide.' });
      return;
    }
    const r = dbStore.upsertPaymentMethod(req.staffUser!, String(req.params.boutiqueId), {
      method: method as never,
      accountIdentifier: String(req.body?.accountIdentifier ?? ''),
      label: req.body?.label ? String(req.body.label) : undefined,
      accountHolderName: req.body?.accountHolderName ? String(req.body.accountHolderName) : undefined,
      active: req.body?.active !== false,
    });
    if (!r.ok) { res.status(400).json({ error: r.error }); return; }
    res.status(201).json({ method: r.method });
  });

  router.delete('/boutiques/:boutiqueId/payment-methods/:method', staffAuthGuard, (req: AuthenticatedRequest, res) => {
    const r = dbStore.deletePaymentMethod(req.staffUser!, String(req.params.boutiqueId), String(req.params.method));
    if (!r.ok) { res.status(400).json({ error: r.error }); return; }
    res.json({ ok: true });
  });

  // M14 — Revue des paiements (boutique)
  router.get('/boutiques/:boutiqueId/payment-reviews', staffAuthGuard, requirePermissions('payment.verify'), (req: AuthenticatedRequest, res) => {
    const storeId = req.staffUser!.role === 'SUPERADMIN' ? String(req.params.boutiqueId) : req.staffUser!.storeIds[0];
    res.json({ attempts: dbStore.listPaymentReviews(storeId).filter((a) => a.status === 'DECLARED' || a.status === 'INITIATED') });
  });

  router.post('/boutiques/:boutiqueId/payment-attempts/:attemptId/confirm', staffAuthGuard, requirePermissions('payment.approve'), (req: AuthenticatedRequest, res) => {
    const r = dbStore.reviewPayment(req.staffUser!, String(req.params.attemptId), true, String(req.body?.motif ?? 'Confirmé'));
    if (!r.ok) { res.status(400).json({ error: r.error }); return; }
    res.json({ attempt: r.attempt });
  });

  router.post('/boutiques/:boutiqueId/payment-attempts/:attemptId/reject', staffAuthGuard, requirePermissions('payment.approve'), (req: AuthenticatedRequest, res) => {
    const r = dbStore.reviewPayment(req.staffUser!, String(req.params.attemptId), false, String(req.body?.motif ?? ''));
    if (!r.ok) { res.status(400).json({ error: r.error }); return; }
    res.json({ attempt: r.attempt });
  });

  // M00 — Médias côté client (aperçu + téléchargement protégé)
  router.get('/client/media', clientAuthGuard, (req: ClientAuthenticatedRequest, res) => {
    const account = req.clientAccount!;
    const assets = dbStore.listMediaAssets().filter((m) => dbStore.canClientDownloadMedia(account.id, m.id));
    res.json({ assets });
  });

  router.get('/client/media/:id/download', clientAuthGuard, async (req: ClientAuthenticatedRequest, res) => {
    const account = req.clientAccount!;
    const result = dbStore.getMediaForDownload(account.id, String(req.params.id));
    if (!result.ok) { res.status(result.status).json({ error: result.error }); return; }
    try {
      const { getStorage } = await import('../../infrastructure/storage/object-storage.ts');
      const stored = result.media.storageKey ? getStorage() : null;
      const buf = stored && result.media.storageKey
        ? await stored.get(result.media.storageKey)
        : Buffer.from(result.media.contentBase64, 'base64');
      res.setHeader('Content-Type', result.media.mimeType);
      res.setHeader('Content-Disposition', `attachment; filename="${result.media.fileName.replace(/"/g, '')}"`);
      res.send(buf);
    } catch {
      res.status(404).json({ error: 'Fichier indisponible.' });
    }
  });

  // M13 — Paiements client (soumission Mobile Money / Carte + référence SMS)
  router.post('/client/payments', clientAuthGuard, (req: ClientAuthenticatedRequest, res) => {
    const account = req.clientAccount!;
    const method = String(req.body?.method ?? 'MVOLA');
    if (!['MVOLA', 'ORANGE_MONEY', 'AIRTEL_MONEY', 'CARD'].includes(method)) {
      res.status(400).json({ error: 'Méthode de paiement invalide.' });
      return;
    }
    const result = dbStore.createPaymentRequest({
      storeId: String(req.body?.storeId ?? ''),
      orderId: req.body?.orderId ? String(req.body.orderId) : undefined,
      customerId: account.customerId,
      amount: Number(req.body?.amount ?? 0),
      method: method as never,
      reference: String(req.body?.reference ?? ''),
      smsProof: req.body?.smsProof ? String(req.body.smsProof) : undefined,
      payerPhone: req.body?.payerPhone ? String(req.body.payerPhone) : undefined,
      payerName: req.body?.payerName ? String(req.body.payerName) : undefined,
      submittedById: account.id,
    });
    if (!result.ok) { res.status(400).json({ error: result.error }); return; }
    res.status(201).json({ payment: result.payment });
  });

  router.get('/client/payments', clientAuthGuard, (req: ClientAuthenticatedRequest, res) => {
    res.json({ payments: dbStore.listClientPayments(req.clientAccount!.customerId) });
  });

  // M14 — Checkout groupé → commandes par boutique
  router.post('/client/checkout/confirm', clientAuthGuard, (req: ClientAuthenticatedRequest, res) => {
    const account = req.clientAccount!;
    const items = Array.isArray(req.body?.items) ? req.body.items : [];
    const result = dbStore.confirmCheckout({
      clientId: account.customerId,
      customerName: account.name,
      customerPhone: account.phone ?? '',
      items: items.map((it: { storeId?: string; productId?: string; quantity?: number }) => ({ storeId: String(it.storeId ?? ''), productId: String(it.productId ?? ''), quantity: Number(it.quantity ?? 1) })),
      idempotencyKey: req.headers['idempotency-key'] ? String(req.headers['idempotency-key']) : req.body?.idempotencyKey ? String(req.body.idempotencyKey) : undefined,
    });
    if (!result.ok) { res.status(400).json({ error: result.error }); return; }
    res.status(201).json({ group: result.group, orders: result.orders });
  });

  router.get('/client/orders', clientAuthGuard, (req: ClientAuthenticatedRequest, res) => {
    res.json({ orders: dbStore.listClientOrders(req.clientAccount!.customerId) });
  });

  router.get('/client/orders/:id/payment-methods', clientAuthGuard, (req: ClientAuthenticatedRequest, res) => {
    const order = dbStore.listClientOrders(req.clientAccount!.customerId).find((o) => o.id === String(req.params.id));
    if (!order) { res.status(404).json({ error: 'Commande introuvable.' }); return; }
    res.json({ methods: dbStore.getPaymentMethods(order.boutiqueId ?? '') });
  });

  router.post('/client/orders/:id/payment-attempts', clientAuthGuard, (req: ClientAuthenticatedRequest, res) => {
    const r = dbStore.createPaymentAttempt(req.clientAccount!.customerId, String(req.params.id), String(req.body?.provider ?? 'mobile_money'));
    if (!r.ok) { res.status(400).json({ error: r.error }); return; }
    res.status(201).json({ attempt: r.attempt });
  });

  router.post('/client/payment-attempts/:id/declarations', clientAuthGuard, (req: ClientAuthenticatedRequest, res) => {
    const r = dbStore.declarePayment(req.clientAccount!.customerId, String(req.params.id), String(req.body?.reference ?? ''), req.body?.evidence ? String(req.body.evidence) : undefined);
    if (!r.ok) { res.status(400).json({ error: r.error }); return; }
    res.json({ attempt: r.attempt });
  });

  // M14 — Suivi livraison client (temps réel)
  router.get('/client/deliveries', clientAuthGuard, (req: ClientAuthenticatedRequest, res) => {
    res.json({ deliveries: dbStore.listClientDeliveries(req.clientAccount!.customerId) });
  });

  router.get('/client/deliveries/:orderId', clientAuthGuard, (req: ClientAuthenticatedRequest, res) => {
    const r = dbStore.trackDelivery(req.clientAccount!.customerId, String(req.params.orderId));
    if (!r.ok) { res.status(r.status).json({ error: r.error }); return; }
    res.json({ delivery: r.delivery, distanceKm: r.distanceKm });
  });

  // M03 — Bibliothèque numérique (client)
  router.get('/client/library', clientAuthGuard, (req: ClientAuthenticatedRequest, res) => {
    res.json({ items: dbStore.listClientLibrary(req.clientAccount!.customerId) });
  });

  router.get('/client/library/:id', clientAuthGuard, (req: ClientAuthenticatedRequest, res) => {
    const r = dbStore.getLibraryItem(req.clientAccount!.customerId, String(req.params.id));
    if (!r.ok) { res.status(r.status).json({ error: r.error }); return; }
    res.json({ entitlement: r.entitlement, assets: r.assets, progress: r.progress });
  });

  router.get('/client/library/assets/:assetId/download', clientAuthGuard, (req: ClientAuthenticatedRequest, res) => {
    const r = dbStore.downloadDigitalAsset(req.clientAccount!.customerId, String(req.params.assetId));
    if (!r.ok) { res.status(r.status).json({ error: r.error }); return; }
    const buf = Buffer.from(r.asset.contentBase64, 'base64');
    res.setHeader('Content-Type', r.asset.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="${r.asset.fileName.replace(/"/g, '')}"`);
    res.send(buf);
  });

  router.put('/client/library/:id/progress', clientAuthGuard, (req: ClientAuthenticatedRequest, res) => {
    const p = dbStore.updateLearningProgress(req.clientAccount!.customerId, String(req.params.id), String(req.body?.contentId ?? ''), Number(req.body?.positionSeconds ?? 0), Number(req.body?.completionPercent ?? 0));
    res.json({ progress: p });
  });

  // =========================================================================
  // M01 — Superadmin & boutiques (administration centrale)
  // =========================================================================
  router.get('/platform/dashboard', staffAuthGuard, requirePermissions('stores.manage'), (_req, res) => {
    res.json(dbStore.platformDashboard());
  });

  // M10 — Régénérer les images du catalogue (démo)
  router.post('/platform/images/regenerate', staffAuthGuard, requirePermissions('stores.manage'), (_req, res) => {
    res.json({ ok: true, count: dbStore.regenerateCatalogImages() });
  });

  // M10 — Reset ciblé du catalogue (boutiques conservées)
  router.post('/platform/catalog/reset', staffAuthGuard, requirePermissions('stores.manage'), (_req, res) => {
    res.json({ ok: true, ...dbStore.resetCatalog() });
  });

  router.get('/platform/boutiques', staffAuthGuard, requireSuperadmin(), requirePermissions('stores.manage'), (req: AuthenticatedRequest, res) => {
    const search = typeof req.query.search === 'string' ? sanitizeText(req.query.search, 120) : undefined;
    const lifecycle = typeof req.query.lifecycle === 'string' ? sanitizeText(req.query.lifecycle, 40) : undefined;
    const organizationId = typeof req.query.organizationId === 'string' ? sanitizeText(req.query.organizationId, 80) : undefined;
    res.json({ boutiques: dbStore.listBoutiques({ search, lifecycle, organizationId }) });
  });

  router.post('/platform/boutiques', staffAuthGuard, requireSuperadmin(), requirePermissions('stores.manage'), async (req: AuthenticatedRequest, res) => {
    const result = dbStore.createBoutique(req.staffUser!, req.body ?? {});
    if (!result.ok) { res.status(400).json({ error: result.error }); return; }
    try {
      await dbStore.flushRemoteSync();
    } catch {
      res.status(503).json({ error: 'Création non confirmée : la base de données est indisponible.' });
      return;
    }
    res.status(201).json({ boutique: result.store });
  });

  router.get('/platform/boutiques/:id', staffAuthGuard, requireSuperadmin(), requirePermissions('stores.manage'), (req: AuthenticatedRequest, res) => {
    const store = dbStore.getBoutique(String(req.params.id));
    if (!store) { res.status(404).json({ error: 'Boutique introuvable.' }); return; }
    res.json({ boutique: store, history: dbStore.boutiqueHistory(store.id) });
  });

  router.patch('/platform/boutiques/:id', staffAuthGuard, requireSuperadmin(), requirePermissions('stores.manage'), async (req: AuthenticatedRequest, res) => {
    const result = dbStore.updateBoutique(req.staffUser!, String(req.params.id), req.body ?? {});
    if (!result.ok) { res.status(400).json({ error: result.error }); return; }
    try {
      await dbStore.flushRemoteSync();
    } catch (error) {
      console.error('[platform] Boutique update persistence failed:', error);
      res.status(503).json({ error: 'Modification non confirmée : la base de données est indisponible.' });
      return;
    }
    res.json({ boutique: result.store });
  });

  router.put('/platform/boutiques/:id/admins/:adminId/credentials', staffAuthGuard, requireSuperadmin(), requirePermissions('stores.manage'), async (req: AuthenticatedRequest, res) => {
    const result = dbStore.updateBoutiqueAdminCredentials(
      req.staffUser!,
      String(req.params.id),
      String(req.params.adminId),
      req.body?.newEmail,
      req.body?.newPassword,
    );
    if (!result.ok) {
      res.status(result.error === 'Réservé au superadmin.' ? 403 : 400).json({ error: result.error });
      return;
    }
    try {
      await dbStore.flushRemoteSync();
    } catch {
      res.status(503).json({ error: 'Réinitialisation non confirmée : la base de données est indisponible.' });
      return;
    }
    res.json({ user: result.user, revokedSessions: result.revokedSessions });
  });

  router.post('/platform/boutiques/:id/transition', staffAuthGuard, requireSuperadmin(), requirePermissions('stores.manage'), async (req: AuthenticatedRequest, res) => {
    const action = typeof req.body?.action === 'string' ? req.body.action.trim() : '';
    if (!['activate', 'suspend', 'reactivate', 'archive'].includes(action)) {
      res.status(400).json({ error: 'Action invalide.' });
      return;
    }
    const motif = typeof req.body?.motif === 'string' ? sanitizeText(req.body.motif, 400) : '';
    const result = dbStore.transitionBoutique(req.staffUser!, String(req.params.id), action as 'activate' | 'suspend' | 'reactivate' | 'archive', motif);
    if (!result.ok) { res.status(400).json({ error: result.error }); return; }
    try {
      await dbStore.flushRemoteSync();
    } catch {
      res.status(503).json({ error: 'Transition non confirmée : la base de données est indisponible.' });
      return;
    }
    res.json({ boutique: result.store });
  });

  router.post('/platform/boutiques/:id/admin-invitation', staffAuthGuard, requireSuperadmin(), requirePermissions('stores.manage'), async (req: AuthenticatedRequest, res) => {
    const result = dbStore.inviteBoutiqueAdmin(req.staffUser!, String(req.params.id), {
      name: typeof req.body?.name === 'string' ? sanitizeText(req.body.name, 120) : undefined,
      email: typeof req.body?.email === 'string' ? sanitizeText(req.body.email, 160) : '',
    });
    if (!result.ok) { res.status(400).json({ error: result.error }); return; }
    try {
      await dbStore.flushRemoteSync();
    } catch {
      res.status(503).json({ error: 'Invitation non confirmée : la base de données est indisponible.' });
      return;
    }
    res.status(201).json({ ok: true, userId: result.userId, invitationToken: result.invitationToken });
  });

  // =========================================================================
  // M04 — Cycle de vie (activation / suspension / réactivation)
  // =========================================================================
  router.get('/platform/lifecycle/overview', staffAuthGuard, requirePermissions('stores.manage'), (_req, res) => {
    res.json(dbStore.lifecycleOverview());
  });

  router.get('/platform/lifecycle/requests', staffAuthGuard, requirePermissions('stores.manage'), (req: AuthenticatedRequest, res) => {
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    res.json({ requests: dbStore.listLifecycleRequests(status) });
  });

  router.post('/platform/lifecycle/requests/:id/decision', staffAuthGuard, requirePermissions('stores.manage'), (req: AuthenticatedRequest, res) => {
    const approve = req.body?.approve === true;
    const result = dbStore.decideLifecycleRequest(req.staffUser!, String(req.params.id), approve, String(req.body?.reason ?? ''));
    if (!result.ok) { res.status(400).json({ error: result.error }); return; }
    res.json({ request: result.request, boutique: result.boutique });
  });

  router.post('/platform/lifecycle/boutiques/:id/blocks', staffAuthGuard, requirePermissions('stores.manage'), (req: AuthenticatedRequest, res) => {
    const type = String(req.body?.type ?? 'ADMINISTRATIVE');
    if (!['FINANCIAL', 'COMPLIANCE', 'SECURITY', 'ADMINISTRATIVE', 'VOLUNTARY', 'CONFIGURATION'].includes(type)) {
      res.status(400).json({ error: 'Type de blocage invalide.' });
      return;
    }
    const result = dbStore.addLifecycleBlock(req.staffUser!, String(req.params.id), type as 'FINANCIAL', String(req.body?.reasonCode ?? 'MANUAL'), String(req.body?.reasonSummary ?? ''));
    if (!result.ok) { res.status(400).json({ error: result.error }); return; }
    res.status(201).json({ block: result.block });
  });

  router.post('/platform/lifecycle/blocks/:id/clear', staffAuthGuard, requirePermissions('stores.manage'), (req: AuthenticatedRequest, res) => {
    const result = dbStore.clearLifecycleBlock(req.staffUser!, String(req.params.id));
    if (!result.ok) { res.status(400).json({ error: result.error }); return; }
    res.json({ ok: true });
  });

  router.get('/boutiques/:id/lifecycle/eligibility', staffAuthGuard, (req: AuthenticatedRequest, res) => {
    res.json(dbStore.eligibility(String(req.params.id)));
  });

  router.get('/boutiques/:id/lifecycle/blocks', staffAuthGuard, (req: AuthenticatedRequest, res) => {
    res.json({ blocks: dbStore.listLifecycleBlocks(String(req.params.id)) });
  });

  router.post('/boutiques/:id/lifecycle/activation-requests', staffAuthGuard, (req: AuthenticatedRequest, res) => {
    const result = dbStore.createLifecycleRequest(req.staffUser!, String(req.params.id), 'ACTIVATE', String(req.body?.reason ?? ''));
    if (!result.ok) { res.status(400).json({ error: result.error }); return; }
    res.status(201).json({ request: result.request });
  });

  router.post('/boutiques/:id/lifecycle/suspension-requests', staffAuthGuard, requirePermissions('stores.manage'), (req: AuthenticatedRequest, res) => {
    const result = dbStore.createLifecycleRequest(req.staffUser!, String(req.params.id), 'SUSPEND', String(req.body?.reason ?? ''));
    if (!result.ok) { res.status(400).json({ error: result.error }); return; }
    res.status(201).json({ request: result.request });
  });

  router.post('/boutiques/:id/lifecycle/reactivation-requests', staffAuthGuard, (req: AuthenticatedRequest, res) => {
    const result = dbStore.createLifecycleRequest(req.staffUser!, String(req.params.id), 'REACTIVATE', String(req.body?.reason ?? ''));
    if (!result.ok) { res.status(400).json({ error: result.error }); return; }
    res.status(201).json({ request: result.request });
  });

  router.get('/products', staffAuthGuard, requirePermissions('catalog.view'), (req: AuthenticatedRequest, res) => {
    const actor = req.staffUser!;
    if (actor.role === 'SUPERADMIN') {
      res.status(403).json({ error: 'Le Superadmin ne gère pas le catalogue métier des boutiques.' });
      return;
    }
    const products = dbStore.products.filter((p) => canAccessStore(actor, p.storeId));
    const productIds = new Set(products.map((p) => p.id));
    const variants = dbStore.variants.filter((v) => productIds.has(v.productId));
    res.json({ products, variants });
  });

  router.post('/products', staffAuthGuard, requirePermissions('catalog.edit'), (req: AuthenticatedRequest, res) => {
    const actor = req.staffUser!;
    if (actor.role === 'SUPERADMIN') {
      res.status(403).json({ error: 'Le Superadmin ne crée pas de produits dans les boutiques.' });
      return;
    }
    // DTO validation (TECH-PRODUCT §43)
    const body = req.body ?? {};
    const productInput = body.product ?? {};
    const name = typeof productInput.name === 'string' ? productInput.name.trim() : '';
    const reference = typeof productInput.reference === 'string' ? productInput.reference.trim() : '';
    const price = productInput.price !== undefined ? Number(productInput.price) : 0;
    const tvaRate = productInput.tvaRate !== undefined ? Number(productInput.tvaRate) : 20;
    if (name.length < 2 || name.length > 150) {
      res.status(400).json({ error: 'Le nom du produit doit contenir entre 2 et 150 caractères.' });
      return;
    }
    if (reference.length === 0 || reference.length > 100) {
      res.status(400).json({ error: 'La référence est obligatoire (max 100 caractères).' });
      return;
    }
    if (!Number.isFinite(price) || price < 0) {
      res.status(400).json({ error: 'Le prix doit être un nombre positif ou nul.' });
      return;
    }
    if (!Number.isFinite(tvaRate) || tvaRate < 0 || tvaRate > 100) {
      res.status(400).json({ error: 'Le taux de TVA doit être compris entre 0 et 100.' });
      return;
    }
    if (productInput.categoryId && typeof productInput.categoryId === 'string') {
      const cat = dbStore.categories.find((c) => c.id === productInput.categoryId);
      if (!cat || cat.status !== 'active') {
        res.status(400).json({ error: 'La catégorie sélectionnée est inactive ou introuvable.' });
        return;
      }
    }
    const result = dbStore.createProduct(actor, req.body ?? {});
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.status(201).json({ product: result.product, variants: result.variants });
  });

  router.put('/products/:id', staffAuthGuard, requirePermissions('catalog.edit'), (req: AuthenticatedRequest, res) => {
    const actor = req.staffUser!;
    const idx = dbStore.products.findIndex((p) => p.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Produit introuvable.' });
      return;
    }
    const existing = dbStore.products[idx];
    if (!canAccessStore(actor, existing.storeId)) {
      res.status(403).json({ error: 'Accès boutique refusé.' });
      return;
    }
    const body = req.body ?? {};
    const nextPrice = body.price !== undefined ? Number(body.price) : existing.price;
    const nextTva = body.tvaRate !== undefined ? Number(body.tvaRate) : existing.tvaRate;
    if (!Number.isFinite(nextPrice) || nextPrice < 0) {
      res.status(400).json({ error: 'Prix produit invalide.' });
      return;
    }
    if (!Number.isFinite(nextTva) || nextTva < 0 || nextTva > 100) {
      res.status(400).json({ error: 'Taux de TVA invalide.' });
      return;
    }
    const validStatus = body.status === 'active' || body.status === 'draft' || body.status === 'archived'
      ? body.status
      : existing.status;

    dbStore.products[idx] = {
      ...existing,
      name: body.name ? sanitizeText(body.name, 160) : existing.name,
      brand: body.brand ? sanitizeText(body.brand, 100) : existing.brand,
      categoryId: body.categoryId ? sanitizeText(body.categoryId, 80) : existing.categoryId,
      price: nextPrice,
      tvaRate: nextTva,
      status: validStatus,
      published: body.published !== undefined ? Boolean(body.published) : existing.published,
      marketplaceVisible:
        body.marketplaceVisible !== undefined ? Boolean(body.marketplaceVisible) : existing.marketplaceVisible,
      channels: Array.isArray(body.channels) ? (body.channels as ChannelType[]) : existing.channels,
      description: body.description !== undefined ? sanitizeText(body.description, 2000) : existing.description,
      updatedAt: new Date().toISOString(),
    };
    dbStore.addAudit({
      entityType: 'product',
      entityId: existing.id,
      action: 'update',
      actorId: actor.id,
      actorName: actor.name,
      storeId: existing.storeId,
      summary: `Mise à jour produit ${dbStore.products[idx].name}`,
    });
    dbStore.save();
    res.json({ product: dbStore.products[idx] });
  });

  router.post(
    '/products/:id/duplicate',
    staffAuthGuard,
    requirePermissions('catalog.edit'),
    (req: AuthenticatedRequest, res) => {
      const result = dbStore.duplicateProduct(req.staffUser!, String(req.params.id));
      if (!result.ok) {
        res.status(400).json({ error: result.error });
        return;
      }
      res.status(201).json({ product: result.product, variants: result.variants });
    },
  );

  // --- Product lifecycle endpoints (CDC-PRODUCT) ---

  router.post(
    '/products/:id/archive',
    staffAuthGuard,
    requirePermissions('catalog.edit'),
    checkIdempotency,
    (req: AuthenticatedRequest, res) => {
      const actor = req.staffUser!;
      const product = dbStore.products.find((p) => p.id === req.params.id);
      if (!product) {
        res.status(404).json({ error: 'Produit introuvable.' });
        return;
      }
      if (!canAccessStore(actor, product.storeId)) {
        res.status(403).json({ error: 'Accès boutique refusé.' });
        return;
      }
      const result = dbStore.setProductStatus(actor, product.id, 'archived');
      if (!result.ok) {
        res.status(400).json({ error: result.error });
        return;
      }
      res.json({ product: result.product });
    },
  );

  router.post(
    '/products/:id/publish',
    staffAuthGuard,
    requirePermissions('catalog.edit'),
    checkIdempotency,
    (req: AuthenticatedRequest, res) => {
      const actor = req.staffUser!;
      const product = dbStore.products.find((p) => p.id === req.params.id);
      if (!product) {
        res.status(404).json({ error: 'Produit introuvable.' });
        return;
      }
      if (!canAccessStore(actor, product.storeId)) {
        res.status(403).json({ error: 'Accès boutique refusé.' });
        return;
      }
      const result = dbStore.setProductStatus(actor, product.id, 'published');
      if (!result.ok) {
        res.status(400).json({ error: result.error });
        return;
      }
      res.json({ product: result.product });
    },
  );

  router.post(
    '/products/:id/unpublish',
    staffAuthGuard,
    requirePermissions('catalog.edit'),
    checkIdempotency,
    (req: AuthenticatedRequest, res) => {
      const actor = req.staffUser!;
      const product = dbStore.products.find((p) => p.id === req.params.id);
      if (!product) {
        res.status(404).json({ error: 'Produit introuvable.' });
        return;
      }
      if (!canAccessStore(actor, product.storeId)) {
        res.status(403).json({ error: 'Accès boutique refusé.' });
        return;
      }
      const result = dbStore.setProductStatus(actor, product.id, 'suspended');
      if (!result.ok) {
        res.status(400).json({ error: result.error });
        return;
      }
      res.json({ product: result.product });
    },
  );

  router.post(
    '/products/:id/suppliers',
    staffAuthGuard,
    requirePermissions('catalog.edit'),
    checkIdempotency,
    (req: AuthenticatedRequest, res) => {
      const actor = req.staffUser!;
      const product = dbStore.products.find((p) => p.id === req.params.id);
      if (!product) {
        res.status(404).json({ error: 'Produit introuvable.' });
        return;
      }
      if (!canAccessStore(actor, product.storeId)) {
        res.status(403).json({ error: 'Accès boutique refusé.' });
        return;
      }
      const result = dbStore.upsertSupplierProduct(actor, {
        productId: product.id,
        ...req.body,
      });
      if (!result.ok) {
        res.status(400).json({ error: result.error });
        return;
      }
      res.status(201).json({ supplier: result.supplier });
    },
  );

  router.post(
    '/products/:id/marketplace/submit',
    staffAuthGuard,
    requirePermissions('catalog.edit'),
    (req: AuthenticatedRequest, res) => {
      const actor = req.staffUser!;
      const product = dbStore.products.find((p) => p.id === req.params.id);
      if (!product) {
        res.status(404).json({ error: 'Produit introuvable.' });
        return;
      }
      if (!canAccessStore(actor, product.storeId)) {
        res.status(403).json({ error: 'Accès boutique refusé.' });
        return;
      }
      product.marketplaceStatus = 'SUBMITTED';
      product.updatedAt = new Date().toISOString();
      dbStore.addAudit({
        entityType: 'product',
        entityId: product.id,
        action: 'marketplace.submit',
        actorId: actor.id,
        actorName: actor.name,
        storeId: product.storeId,
        summary: `Soumission marketplace produit ${product.name}`,
      });
      dbStore.save();
      res.json({ product });
    },
  );

  router.post(
    '/products/:id/marketplace/approve',
    staffAuthGuard,
    requirePermissions('catalog.edit'),
    (req: AuthenticatedRequest, res) => {
      const actor = req.staffUser!;
      if (actor.role !== 'SUPERADMIN' && actor.role !== 'ADMIN') {
        res.status(403).json({ error: 'Seuls les admins peuvent approuver les produits marketplace.' });
        return;
      }
      const product = dbStore.products.find((p) => p.id === req.params.id);
      if (!product) {
        res.status(404).json({ error: 'Produit introuvable.' });
        return;
      }
      product.marketplaceStatus = 'APPROVED';
      product.updatedAt = new Date().toISOString();
      dbStore.addAudit({
        entityType: 'product',
        entityId: product.id,
        action: 'marketplace.approve',
        actorId: actor.id,
        actorName: actor.name,
        storeId: product.storeId,
        summary: `Approbation marketplace produit ${product.name}`,
      });
      dbStore.save();
      res.json({ product });
    },
  );

  // --- Product restore (TECH-PRODUCT §32) ---
  router.post('/products/:id/restore', staffAuthGuard, requirePermissions('catalog.edit'), (req: AuthenticatedRequest, res) => {
    const actor = req.staffUser!;
    const product = dbStore.products.find((p) => p.id === req.params.id);
    if (!product) {
      res.status(404).json({ error: 'Produit introuvable.' });
      return;
    }
    if (!canAccessStore(actor, product.storeId)) {
      res.status(403).json({ error: 'Accès boutique refusé.' });
      return;
    }
    const result = dbStore.setProductStatus(actor, product.id, 'draft');
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ product: result.product });
  });

  // --- Product media (TECH-PRODUCT §33) ---
  router.post('/products/:id/media', staffAuthGuard, requirePermissions('catalog.edit'), checkIdempotency, (req: AuthenticatedRequest, res) => {
    const actor = req.staffUser!;
    const product = dbStore.products.find((p) => p.id === req.params.id);
    if (!product) {
      res.status(404).json({ error: 'Produit introuvable.' });
      return;
    }
    if (!canAccessStore(actor, product.storeId)) {
      res.status(403).json({ error: 'Accès boutique refusé.' });
      return;
    }
    const url = req.body?.url as string;
    if (!url?.trim()) {
      res.status(400).json({ error: 'URL image requise.' });
      return;
    }
    product.images = [...(product.images ?? []), url.trim()];
    product.version = (product.version ?? 1) + 1;
    product.updatedAt = new Date().toISOString();
    dbStore.addAudit({
      entityType: 'product',
      entityId: product.id,
      action: 'media.add',
      actorId: actor.id,
      actorName: actor.name,
      storeId: product.storeId,
      summary: `Image ajoutée au produit ${product.name}`,
    });
    dbStore.save();
    res.status(201).json({ product });
  });

  router.delete('/products/:id/media/:mediaId', staffAuthGuard, requirePermissions('catalog.edit'), (req: AuthenticatedRequest, res) => {
    const actor = req.staffUser!;
    const product = dbStore.products.find((p) => p.id === req.params.id);
    if (!product) {
      res.status(404).json({ error: 'Produit introuvable.' });
      return;
    }
    if (!canAccessStore(actor, product.storeId)) {
      res.status(403).json({ error: 'Accès boutique refusé.' });
      return;
    }
    product.images = (product.images ?? []).filter((_, i) => i !== Number(req.params.mediaId));
    product.version = (product.version ?? 1) + 1;
    product.updatedAt = new Date().toISOString();
    dbStore.save();
    res.json({ product });
  });

  // --- Product variants generate (TECH-PRODUCT §36) ---
  router.post('/products/:id/variants/generate', staffAuthGuard, requirePermissions('catalog.edit'), checkIdempotency, async (req: AuthenticatedRequest, res) => {
    const actor = req.staffUser!;
    const product = dbStore.products.find((p) => p.id === req.params.id);
    if (!product) {
      res.status(404).json({ error: 'Produit introuvable.' });
      return;
    }
    if (!canAccessStore(actor, product.storeId)) {
      res.status(403).json({ error: 'Accès boutique refusé.' });
      return;
    }
    const axes = req.body?.axes as Array<{ key: string; label: string; values: string[] }> | undefined;
    if (!axes || axes.length === 0) {
      res.status(400).json({ error: 'Axes de variante requis.' });
      return;
    }
    const { generateVariantCombinations } = await import('../../../../shared/rules.ts');
    const variants = generateVariantCombinations(axes, product.sku || product.reference, product.price);
    dbStore.variants = dbStore.variants.filter((v) => v.productId !== product.id);
    for (const v of variants) {
      dbStore.variants.push({
        id: `var-${crypto.randomUUID().slice(0, 8)}`,
        productId: product.id,
        storeId: product.storeId,
        sku: v.sku,
        barcode: '',
        name: v.name,
        color: v.color,
        size: v.size ?? '',
        storage: v.storage ?? '',
        ram: v.ram ?? '',
        price: v.price,
        status: 'active',
        attributes: v.attributes,
        createdAt: new Date().toISOString(),
      } as any);
    }
    product.version = (product.version ?? 1) + 1;
    product.updatedAt = new Date().toISOString();
    dbStore.addAudit({
      entityType: 'product',
      entityId: product.id,
      action: 'variants.generate',
      actorId: actor.id,
      actorName: actor.name,
      storeId: product.storeId,
      summary: `${variants.length} variantes générées pour ${product.name}`,
    });
    dbStore.save();
    res.status(201).json({ product, variants });
  });

  // --- Product inventory adjust (TECH-PRODUCT §37) ---
  router.post('/products/:id/inventory/adjust', staffAuthGuard, requirePermissions('stock.edit'), checkIdempotency, (req: AuthenticatedRequest, res) => {
    const actor = req.staffUser!;
    const product = dbStore.products.find((p) => p.id === req.params.id);
    if (!product) {
      res.status(404).json({ error: 'Produit introuvable.' });
      return;
    }
    if (!canAccessStore(actor, product.storeId)) {
      res.status(403).json({ error: 'Accès boutique refusé.' });
      return;
    }
    const quantity = Number(req.body?.quantity);
    const reason = req.body?.reason as string;
    if (!Number.isFinite(quantity) || quantity === 0) {
      res.status(400).json({ error: 'Quantité invalide.' });
      return;
    }
    if (!reason?.trim()) {
      res.status(400).json({ error: 'Motif requis pour l’ajustement.' });
      return;
    }
    const variantId = req.body?.variantId as string | undefined;
    const stockRecord = dbStore.stock.find((s) => s.productId === product.id && (!variantId || s.variantId === variantId));
    if (!stockRecord) {
      res.status(404).json({ error: 'Stock introuvable.' });
      return;
    }
    stockRecord.available = Math.max(0, stockRecord.available + quantity);
    dbStore.recordStockMovement(actor, {
      variantId: variantId ?? stockRecord.variantId,
      type: 'adjustment' as any,
      quantity,
      reference: reason.trim(),
      note: reason.trim(),
    });
    product.version = (product.version ?? 1) + 1;
    product.updatedAt = new Date().toISOString();
    dbStore.save();
    res.json({ product, stock: stockRecord });
  });

  // --- Product completeness validation (CDC-PRODUCT Step 15) ---
  router.get(
    '/products/:id/completeness',
    staffAuthGuard,
    requirePermissions('catalog.view'),
    (req: AuthenticatedRequest, res) => {
      const actor = req.staffUser!;
      const product = dbStore.products.find((p) => p.id === req.params.id);
      if (!product) {
        res.status(404).json({ error: 'Produit introuvable.' });
        return;
      }
      if (!canAccessStore(actor, product.storeId)) {
        res.status(403).json({ error: 'Accès boutique refusé.' });
        return;
      }
      const category = dbStore.categories.find((c) => c.id === product.categoryId);
      const variants = dbStore.variants.filter((v) => v.productId === product.id);
      const result = validateProductCompleteness(
        product as any,
        category ? { id: category.id, status: category.status, attributes: category.attributes } : undefined,
        variants as any,
      );
      res.json(result);
    },
  );

  // --- Product update with optimistic locking (version check) ---
  router.patch(
    '/products/:id',
    staffAuthGuard,
    requirePermissions('catalog.edit'),
    (req: AuthenticatedRequest, res) => {
      const actor = req.staffUser!;
      const idx = dbStore.products.findIndex((p) => p.id === req.params.id);
      if (idx === -1) {
        res.status(404).json({ error: 'Produit introuvable.' });
        return;
      }
      const existing = dbStore.products[idx];
      if (!canAccessStore(actor, existing.storeId)) {
        res.status(403).json({ error: 'Accès boutique refusé.' });
        return;
      }
      // Version check for optimistic locking
      const clientVersion = req.body?.version;
      if (clientVersion !== undefined && clientVersion !== (existing.version ?? 1)) {
        res.status(409).json({
          code: 'PRODUCT_VERSION_CONFLICT',
          error: 'Le produit a été modifié par un autre utilisateur. Veuillez recharger.',
          currentVersion: existing.version ?? 1,
        });
        return;
      }
      // Apply update
      const body = req.body ?? {};
      const nextPrice = body.price !== undefined ? Number(body.price) : existing.price;
      const nextTva = body.tvaRate !== undefined ? Number(body.tvaRate) : existing.tvaRate;
      if (!Number.isFinite(nextPrice) || nextPrice < 0) {
        res.status(400).json({ error: 'Prix produit invalide.' });
        return;
      }
      if (!Number.isFinite(nextTva) || nextTva < 0 || nextTva > 100) {
        res.status(400).json({ error: 'Taux de TVA invalide.' });
        return;
      }
      const validStatus = body.status === 'active' || body.status === 'draft' || body.status === 'archived' || body.status === 'inactive' || body.status === 'published' || body.status === 'suspended'
        ? body.status
        : existing.status;

      dbStore.products[idx] = {
        ...existing,
        name: body.name ? sanitizeText(body.name, 160) : existing.name,
        brand: body.brand ? sanitizeText(body.brand, 100) : existing.brand,
        categoryId: body.categoryId ? sanitizeText(body.categoryId, 80) : existing.categoryId,
        price: nextPrice,
        tvaRate: nextTva,
        status: validStatus,
        published: body.published !== undefined ? Boolean(body.published) : existing.published,
        marketplaceVisible: body.marketplaceVisible !== undefined ? Boolean(body.marketplaceVisible) : existing.marketplaceVisible,
        channels: Array.isArray(body.channels) ? (body.channels as ChannelType[]) : existing.channels,
        description: body.description !== undefined ? sanitizeText(body.description, 2000) : existing.description,
        version: (existing.version ?? 1) + 1,
        updatedAt: new Date().toISOString(),
      };
      dbStore.addAudit({
        entityType: 'product',
        entityId: existing.id,
        action: 'update',
        actorId: actor.id,
        actorName: actor.name,
        storeId: existing.storeId,
        summary: `Mise à jour produit ${dbStore.products[idx].name} (v${dbStore.products[idx].version})`,
      });
      dbStore.save();
      res.json({ product: dbStore.products[idx] });
    },
  );

  router.get('/stock', staffAuthGuard, requirePermissions('stock.view'), (req: AuthenticatedRequest, res) => {
    const actor = req.staffUser!;
    const stock = dbStore.stock.filter((s) => canAccessStore(actor, s.storeId));
    const movements = dbStore.stockMovements.filter((m) => canAccessStore(actor, m.storeId));
    res.json({ stock, movements });
  });

  router.post('/stock/movements', staffAuthGuard, requirePermissions('stock.edit'), (req: AuthenticatedRequest, res) => {
    const result = dbStore.recordStockMovement(req.staffUser!, req.body ?? {});
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.status(201).json(result);
  });

  router.get('/pos/sessions', staffAuthGuard, requirePermissions('pos.sell'), (req: AuthenticatedRequest, res) => {
    const actor = req.staffUser!;
    const sessions = dbStore.posSessions.filter((s) => canAccessStore(actor, s.storeId));
    res.json({ sessions });
  });

  router.post('/pos/sessions', staffAuthGuard, requirePermissions('pos.sell'), (req: AuthenticatedRequest, res) => {
    const actor = req.staffUser!;
    const storeId = String(req.body?.storeId || actor.storeIds[0] || '');
    if (!canAccessStore(actor, storeId)) {
      res.status(403).json({ error: 'Boutique non autorisée pour ouvrir une caisse.' });
      return;
    }
    const session = {
      id: `pos-sess-${crypto.randomUUID().slice(0, 8)}`,
      storeId,
      cashierId: actor.id,
      cashierName: actor.name,
      openedAt: new Date().toISOString(),
      closedAt: null,
      openingFloat: Math.max(0, Number(req.body?.openingFloat ?? 0)),
      closingFloat: null,
      salesCount: 0,
      totalCash: 0,
      totalCard: 0,
      totalMobileMoney: 0,
      totalCredit: 0,
      status: 'open' as const,
    };
    dbStore.posSessions.unshift(session);
    dbStore.addAudit({
      entityType: 'pos',
      entityId: session.id,
      action: 'session.open',
      actorId: actor.id,
      actorName: actor.name,
      storeId,
      summary: `Ouverture session caisse (${session.openingFloat} Ar)`,
    });
    dbStore.save();
    res.status(201).json({ session });
  });

  router.post('/pos/sessions/:id/close', staffAuthGuard, requirePermissions('pos.sell'), (req: AuthenticatedRequest, res) => {
    const session = dbStore.posSessions.find((s) => s.id === req.params.id);
    if (!session) {
      res.status(404).json({ error: 'Session de caisse introuvable.' });
      return;
    }
    if (!canAccessStore(req.staffUser!, session.storeId)) {
      res.status(403).json({ error: 'Accès boutique refusé.' });
      return;
    }
    session.status = 'closed';
    session.closedAt = new Date().toISOString();
    session.closingFloat = Number(req.body?.closingFloat ?? session.openingFloat + session.totalCash);
    dbStore.save();
    res.json({ session });
  });

  router.post('/pos/sales', staffAuthGuard, requirePermissions('pos.sell'), (req: AuthenticatedRequest, res) => {
    const actor = req.staffUser!;
    const body = req.body ?? {};
    const session = dbStore.posSessions.find((s) => s.id === body.sessionId && s.status === 'open');
    if (!session) {
      res.status(400).json({ error: 'Aucune session de caisse ouverte sélectionnée.' });
      return;
    }
    if (!canAccessStore(actor, session.storeId)) {
      res.status(403).json({ error: 'Accès boutique refusé.' });
      return;
    }

    const idempotencyKey = sanitizeText(body.idempotencyKey || crypto.randomUUID(), 120);
    const orderRes = dbStore.createOrder({
      idempotencyKey,
      customerId: body.customerId ? sanitizeText(body.customerId, 80) : undefined,
      customerName: sanitizeText(body.customerName || 'Client Comptoir', 140),
      customerPhone: sanitizeText(body.customerPhone || '', 50),
      deliveryMethod: 'pickup',
      deliveryAddress: 'Comptoir boutique',
      source: 'pos',
      items: Array.isArray(body.items) ? body.items : [],
    });

    if (!orderRes.ok) {
      res.status(400).json({ error: orderRes.error });
      return;
    }

    const method = (body.paymentMethod as PaymentMethod) || 'cash';
    const payRes = dbStore.confirmPayment({
      orderId: orderRes.order.id,
      idempotencyKey: `pay-${idempotencyKey}`,
      method,
      amount: orderRes.order.totalAmount,
      reference: `POS-${orderRes.order.orderNumber}`,
    });

    if (!payRes.ok) {
      res.status(400).json({ error: payRes.error });
      return;
    }

    if (!orderRes.deduplicated) {
      session.salesCount += 1;
      if (method === 'cash') session.totalCash += orderRes.order.totalAmount;
      if (method === 'card') session.totalCard += orderRes.order.totalAmount;
      if (method === 'mobile_money') session.totalMobileMoney += orderRes.order.totalAmount;
      if (method === 'credit') session.totalCredit += orderRes.order.totalAmount;

      dbStore.addAudit({
        entityType: 'pos',
        entityId: orderRes.order.id,
        action: 'sale',
        actorId: actor.id,
        actorName: actor.name,
        storeId: session.storeId,
        summary: `Vente POS ${orderRes.order.orderNumber} (${orderRes.order.totalAmount} Ar, ${method})`,
      });
      dbStore.save();
    }

    res.status(orderRes.deduplicated ? 200 : 201).json({
      order: payRes.order,
      payment: payRes.payment,
      session,
      deduplicated: orderRes.deduplicated,
    });
  });

  router.get('/customers', staffAuthGuard, requirePermissions('customers.view'), (_req, res) => {
    res.json({ customers: dbStore.customers.map(sanitizeCustomer) });
  });

  router.post('/customers', staffAuthGuard, requirePermissions('customers.edit'), (req: AuthenticatedRequest, res) => {
    const body = req.body ?? {};
    const name = sanitizeText(body.name, 140);
    if (!name) {
      res.status(400).json({ error: 'Le nom du client est obligatoire.' });
      return;
    }
    const customer: Customer = {
      id: `cust-${crypto.randomUUID().slice(0, 8)}`,
      type: body.type === 'business' ? 'business' : 'individual',
      name,
      email: sanitizeText(body.email, 160),
      phone: sanitizeText(body.phone, 50),
      addresses: Array.isArray(body.addresses) ? body.addresses : [],
      storeIds: Array.isArray(body.storeIds) ? body.storeIds : req.staffUser!.storeIds,
      status: body.status === 'inactive' || body.status === 'blocked' ? body.status : 'active',
      notes: sanitizeText(body.notes, 500),
      creditBalance: 0,
      totalSpent: 0,
      orderCount: 0,
      createdAt: new Date().toISOString(),
    };
    dbStore.customers.unshift(customer);
    dbStore.addAudit({
      entityType: 'customer',
      entityId: customer.id,
      action: 'create',
      actorId: req.staffUser!.id,
      actorName: req.staffUser!.name,
      storeId: null,
      summary: `Création client ${customer.name}`,
    });
    dbStore.save();
    res.status(201).json({ customer: sanitizeCustomer(customer) });
  });

  router.put('/customers/:id', staffAuthGuard, requirePermissions('customers.edit'), (req: AuthenticatedRequest, res) => {
    const idx = dbStore.customers.findIndex((c) => c.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Client introuvable.' });
      return;
    }
    const curr = dbStore.customers[idx];
    const body = req.body ?? {};
    // Whitelist editable fields strictly — never allow overwriting totalSpent, orderCount, creditBalance, id
    const validStatus =
      body.status === 'active' ||
      body.status === 'inactive' ||
      body.status === 'blocked' ||
      body.status === 'archived'
        ? body.status
        : curr.status;
    dbStore.customers[idx] = {
      ...curr,
      type: body.type === 'business' || body.type === 'individual' ? body.type : curr.type,
      name: typeof body.name === 'string' && body.name.trim() ? sanitizeText(body.name, 140) : curr.name,
      email: typeof body.email === 'string' ? sanitizeText(body.email, 160) : curr.email,
      phone: typeof body.phone === 'string' ? sanitizeText(body.phone, 50) : curr.phone,
      addresses: Array.isArray(body.addresses) ? body.addresses : curr.addresses,
      storeIds: Array.isArray(body.storeIds) ? body.storeIds.map(String) : curr.storeIds,
      status: validStatus,
      notes: typeof body.notes === 'string' ? sanitizeText(body.notes, 500) : curr.notes,
    };
    dbStore.addAudit({
      entityType: 'customer',
      entityId: curr.id,
      action: 'update',
      actorId: req.staffUser!.id,
      actorName: req.staffUser!.name,
      storeId: null,
      summary: `Mise à jour fiche client ${dbStore.customers[idx].name}`,
    });
    dbStore.save();
    res.json({ customer: sanitizeCustomer(dbStore.customers[idx]) });
  });

  router.get('/customers/duplicates', staffAuthGuard, requirePermissions('customers.view'), (_req, res) => {
    res.json({ duplicates: dbStore.findCustomerDuplicates() });
  });

  router.post('/customers/merge', staffAuthGuard, requirePermissions('customers.edit'), (req: AuthenticatedRequest, res) => {
    const result = dbStore.mergeCustomers(
      req.staffUser!,
      String(req.body?.primaryId ?? ''),
      String(req.body?.duplicateId ?? ''),
    );
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ customer: result.customer });
  });

  // --- Customer lifecycle endpoints (CDC_CLIENT) ---
  router.post('/customers/:id/archive', staffAuthGuard, requirePermissions('customers.edit'), (req: AuthenticatedRequest, res) => {
    const customer = dbStore.customers.find((c) => c.id === req.params.id);
    if (!customer) { res.status(404).json({ error: 'Client introuvable.' }); return; }
    customer.status = 'archived';
    customer.archivedAt = new Date().toISOString();
    customer.version = (customer.version ?? 1) + 1;
    dbStore.save();
    res.json({ customer });
  });

  router.post('/customers/:id/block', staffAuthGuard, requirePermissions('customers.edit'), (req: AuthenticatedRequest, res) => {
    const customer = dbStore.customers.find((c) => c.id === req.params.id);
    if (!customer) { res.status(404).json({ error: 'Client introuvable.' }); return; }
    customer.status = 'blocked';
    customer.blockedAt = new Date().toISOString();
    customer.blockedReason = String(req.body?.reason ?? '').slice(0, 240);
    customer.version = (customer.version ?? 1) + 1;
    dbStore.save();
    res.json({ customer });
  });

  router.post('/customers/:id/unblock', staffAuthGuard, requirePermissions('customers.edit'), (req: AuthenticatedRequest, res) => {
    const customer = dbStore.customers.find((c) => c.id === req.params.id);
    if (!customer) { res.status(404).json({ error: 'Client introuvable.' }); return; }
    customer.status = 'active';
    customer.blockedAt = undefined;
    customer.blockedReason = undefined;
    customer.version = (customer.version ?? 1) + 1;
    dbStore.save();
    res.json({ customer });
  });

  router.post('/customers/:id/primary-store', staffAuthGuard, requirePermissions('customers.edit'), (req: AuthenticatedRequest, res) => {
    const customer = dbStore.customers.find((c) => c.id === req.params.id);
    if (!customer) { res.status(404).json({ error: 'Client introuvable.' }); return; }
    const storeId = String(req.body?.storeId ?? '');
    if (storeId && !customer.storeIds.includes(storeId)) {
      res.status(400).json({ error: 'Le client n’est pas rattaché à cette boutique.' });
      return;
    }
    customer.primaryStoreId = storeId || undefined;
    customer.version = (customer.version ?? 1) + 1;
    dbStore.save();
    res.json({ customer });
  });

  router.post('/customers/:id/contacts', staffAuthGuard, requirePermissions('customers.edit'), (req: AuthenticatedRequest, res) => {
    const customer = dbStore.customers.find((c) => c.id === req.params.id);
    if (!customer) { res.status(404).json({ error: 'Client introuvable.' }); return; }
    const type = req.body?.type === 'EMAIL' ? 'EMAIL' : 'PHONE';
    const value = String(req.body?.value ?? '').trim();
    if (!value) { res.status(400).json({ error: 'Valeur requise.' }); return; }
    // Add to contacts array (stored in notes for now, or extend Customer model)
    const contact = { id: `contact-${Date.now()}`, customerId: customer.id, type, value, isPrimary: false, createdAt: new Date().toISOString() };
    // Store in a simple array on the customer object
    (customer as any).contacts = [...((customer as any).contacts ?? []), contact];
    customer.version = (customer.version ?? 1) + 1;
    dbStore.save();
    res.status(201).json({ contact });
  });

  router.get('/orders', staffAuthGuard, requirePermissions('orders.view'), (req: AuthenticatedRequest, res) => {
    const actor = req.staffUser!;
    const orders = dbStore.orders.filter((o) =>
      actor.role === 'SUPERADMIN'
        ? true
        : o.storeAllocations.some((alloc) => canAccessStore(actor, alloc.storeId)),
    );
    res.json({ orders, payments: dbStore.payments, returnRequests: dbStore.listReturnRequests(actor), shipments: dbStore.listShipments(actor) });
  });

  router.get('/orders/:id/shipments', staffAuthGuard, requirePermissions('orders.view'), (req: AuthenticatedRequest, res) => {
    const shipments = dbStore.listShipments(req.staffUser!, String(req.params.id));
    const orderExists = dbStore.orders.some((order) => order.id === req.params.id);
    if (!orderExists) { res.status(404).json({ error: 'Commande introuvable.' }); return; }
    res.json({ shipments });
  });

  router.patch('/shipments/:id/status', staffAuthGuard, requirePermissions('orders.manage'), (req: AuthenticatedRequest, res) => {
    const allowed = ['handed_to_carrier', 'in_transit', 'delivered', 'delivery_failed', 'cancelled'];
    const status = String(req.body?.status ?? '');
    if (!allowed.includes(status)) { res.status(400).json({ error: 'Statut de transport invalide.' }); return; }
    const proof = req.body?.proof && typeof req.body.proof === 'object' && ['otp', 'signature', 'photo'].includes(req.body.proof.type)
      ? { type: req.body.proof.type as 'otp' | 'signature' | 'photo', reference: sanitizeText(req.body.proof.reference ?? '', 240) }
      : undefined;
    const result = dbStore.updateShipmentStatus(req.staffUser!, String(req.params.id), status as import('../../../../shared/types.ts').ShipmentStatus, {
      carrierName: sanitizeText(req.body?.carrierName ?? '', 120),
      carrierKey: sanitizeText(req.body?.carrierKey ?? '', 40),
      externalReference: sanitizeText(req.body?.externalReference ?? '', 120),
      courierName: sanitizeText(req.body?.courierName ?? '', 120),
      note: sanitizeText(req.body?.note ?? '', 500),
      locationLabel: sanitizeText(req.body?.locationLabel ?? '', 160),
      proof,
    });
    if (!result.ok) { res.status(400).json({ error: result.error }); return; }
    res.json(result);
  });

  router.post('/orders/returns/:id/decision', staffAuthGuard, requirePermissions('orders.manage'), (req: AuthenticatedRequest, res) => {
    const decision = req.body?.decision === 'approved' || req.body?.decision === 'rejected' ? req.body.decision : null;
    const reason = sanitizeText(req.body?.reason ?? '', 500);
    if (!decision || reason.length < 3) {
      res.status(400).json({ error: 'Décision et motif (3 caractères minimum) requis.' });
      return;
    }
    const result = dbStore.decideReturnRequest(req.staffUser!, String(req.params.id), decision, reason);
    if (!result.ok) { res.status(400).json({ error: result.error }); return; }
    res.json(result);
  });

  router.post('/orders/returns/:id/refund', staffAuthGuard, requirePermissions('orders.manage'), (req: AuthenticatedRequest, res) => {
    const reason = sanitizeText(req.body?.reason ?? '', 500);
    if (reason.length < 3) { res.status(400).json({ error: 'Motif de remboursement requis.' }); return; }
    const result = dbStore.refundReturnRequest(req.staffUser!, String(req.params.id), reason);
    if (!result.ok) { res.status(400).json({ error: result.error }); return; }
    res.json(result);
  });

  router.post('/orders/returns/:id/received', staffAuthGuard, requirePermissions('orders.manage'), (req: AuthenticatedRequest, res) => {
    const result = dbStore.markReturnShipmentReceived(req.staffUser!, String(req.params.id));
    if (!result.ok) { res.status(400).json({ error: result.error }); return; }
    res.json(result);
  });

  router.get('/logistics/alerts', staffAuthGuard, requirePermissions('orders.view'), (req: AuthenticatedRequest, res) => {
    res.json({ alerts: dbStore.listShipmentSlaAlerts(req.staffUser!) });
  });

  router.get('/internal/logistics/sla-alerts', async (req, res) => {
    const secret = process.env.CRON_SECRET;
    const authorization = String(req.headers.authorization ?? '');
    if (!secret || authorization !== `Bearer ${secret}`) { res.status(401).json({ error: 'Non autorisé.' }); return; }
    const superadmin = dbStore.staffUsers.find((user) => user.role === 'SUPERADMIN' && user.active);
    if (!superadmin) { res.status(503).json({ error: 'Superadmin indisponible.' }); return; }
    const alerts = dbStore.listShipmentSlaAlerts(dbStore.getPublicUserById(superadmin.id)!);
    const notified = new Set<string>();
    for (const alert of alerts) {
      const recentlyNotified = dbStore.auditLogs.some((log) =>
        log.entityType === 'shipment' && log.entityId === alert.shipmentId && log.action === `shipment.sla.${alert.state}` &&
        Date.now() - new Date(log.createdAt).getTime() < 60 * 60_000,
      );
      if (recentlyNotified) continue;
      const recipients = dbStore.staffUsers.filter((user) => user.active && (user.role === 'SUPERADMIN' || user.storeIds.includes(alert.storeId)));
      for (const recipient of recipients) {
        const key = `${recipient.id}:${alert.shipmentId}`;
        if (notified.has(key)) continue;
        notified.add(key);
        await sendPushToUser(dbStore, recipient.id, {
          title: alert.state === 'breached' ? 'SLA expédition dépassé' : 'SLA expédition à risque',
          body: `${alert.trackingNumber} · échéance ${new Date(alert.expectedDeliveryAt).toLocaleString('fr-FR')}`,
          url: '/admin?module=orders', icon: '/icon.svg',
        });
      }
      dbStore.addAudit({ entityType: 'shipment', entityId: alert.shipmentId, action: `shipment.sla.${alert.state}`, actorId: superadmin.id, actorName: superadmin.name, storeId: alert.storeId, summary: `Alerte SLA envoyée pour ${alert.trackingNumber}` });
    }
    if (alerts.length > 0) dbStore.save();
    res.json({ alerts: alerts.length, notifications: notified.size });
  });

  router.patch('/orders/:id/status', staffAuthGuard, requirePermissions('orders.manage'), (req: AuthenticatedRequest, res) => {
    const result = dbStore.updateOrderStatus(
      req.staffUser!,
      String(req.params.id),
      String(req.body?.status ?? '') as Order['status'],
    );
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json(result);
  });

  router.post('/orders/:id/payment', staffAuthGuard, requirePermissions('orders.manage'), (req: AuthenticatedRequest, res) => {
    const result = dbStore.confirmPayment({
      orderId: String(req.params.id),
      idempotencyKey: sanitizeText(req.body?.idempotencyKey || crypto.randomUUID(), 120),
      method: (req.body?.method as PaymentMethod) || 'card',
      amount: Number(req.body?.amount ?? 0),
      reference: req.body?.reference ? sanitizeText(req.body.reference, 120) : undefined,
    });
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json(result);
  });

  router.post('/orders/:id/refund', staffAuthGuard, requirePermissions('orders.manage'), (req: AuthenticatedRequest, res) => {
    const result = dbStore.refundOrder(
      req.staffUser!,
      String(req.params.id),
      sanitizeText(req.body?.reason ?? 'Retour client', 200),
    );
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json(result);
  });

  // =========================================================================
  // SUPERADMIN ROUTES (Stores & Subscriptions)
  // =========================================================================

  router.get('/stores', staffAuthGuard, requireSuperadmin(), requirePermissions('stores.manage'), (_req, res) => {
    res.json({ stores: dbStore.stores });
  });

  router.post('/stores', staffAuthGuard, requireSuperadmin(), requirePermissions('stores.manage'), async (req: AuthenticatedRequest, res) => {
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    if (typeof body.name !== 'string') {
      res.status(400).json({ error: 'Nom de boutique requis.' });
      return;
    }
    const name = sanitizeText(body.name, 140);
    if (!name) {
      res.status(400).json({ error: 'Nom de boutique requis.' });
      return;
    }
    if (body.slug !== undefined && typeof body.slug !== 'string') {
      res.status(400).json({ error: 'Slug de boutique invalide.' });
      return;
    }
    const slug = slugify(typeof body.slug === 'string' && body.slug.trim() ? sanitizeText(body.slug, 140) : name);
    if (!slug) {
      res.status(400).json({ error: 'Slug de boutique invalide.' });
      return;
    }
    if (dbStore.stores.some((s) => s.slug === slug)) {
      res.status(400).json({ error: 'Ce slug boutique existe déjà.' });
      return;
    }
    let subscriptionPlan: SubscriptionPlan = 'trial';
    if (body.subscriptionPlan !== undefined) {
      if (
        typeof body.subscriptionPlan !== 'string' ||
        !VALID_SUBSCRIPTION_PLANS.includes(body.subscriptionPlan as SubscriptionPlan)
      ) {
        res.status(400).json({
          error: `Plan d’abonnement invalide. Valeurs autorisées : ${VALID_SUBSCRIPTION_PLANS.join(', ')}.`,
        });
        return;
      }
      subscriptionPlan = body.subscriptionPlan as SubscriptionPlan;
    }
    const imageCheck = sanitizeSafeImageUrl(body.image, 500);
    if (!imageCheck.ok) {
      res.status(400).json({ error: imageCheck.error });
      return;
    }
    const city = typeof body.city === 'string' && body.city.trim()
      ? sanitizeText(body.city, 100)
      : 'Antananarivo';
    const specialty = typeof body.specialty === 'string' && body.specialty.trim()
      ? sanitizeText(body.specialty, 140)
      : 'Commerce multi-catégories';
    const description = typeof body.description === 'string'
      ? sanitizeText(body.description, 1000)
      : '';
    const store = {
      id: `store-${crypto.randomUUID().slice(0, 8)}`,
      slug,
      name,
      city,
      specialty,
      description,
      status: 'active' as const,
      image: imageCheck.url || dbStore.stores[0]?.image || STORE_IMAGES.technova,
      subscriptionPlan,
      published: false,
      verified: body.verified === true,
      lifecycle: 'BROUILLON' as const,
      createdAt: new Date().toISOString(),
    };
    const catalog = getSubscriptionPlanCatalog(store.subscriptionPlan);
    const subscription = {
      id: `sub-${crypto.randomUUID().slice(0, 8)}`,
      storeId: store.id,
      storeName: store.name,
      plan: store.subscriptionPlan,
      monthlyFee: catalog?.monthlyFee ?? 0,
      annualFee: catalog?.annualFee ?? 0,
      status: 'trial' as const,
      renewalDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
      trialEndsAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
      quotaUsers: catalog?.quotaUsers ?? 0,
      quotaProducts: catalog?.quotaProducts ?? null,
      quotaSales: catalog?.quotaSales ?? null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    dbStore.stores.push(store);
    dbStore.subscriptions.push(subscription);
    dbStore.addAudit({
      entityType: 'store',
      entityId: store.id,
      action: 'create',
      actorId: req.staffUser!.id,
      actorName: req.staffUser!.name,
      storeId: store.id,
      summary: `Création boutique ${store.name} par Superadmin`,
    });
    dbStore.save();
    try {
      await dbStore.flushRemoteSync();
    } catch {
      dbStore.stores = dbStore.stores.filter((s) => s.id !== store.id);
      dbStore.subscriptions = dbStore.subscriptions.filter((s) => s.id !== subscription.id);
      res.status(503).json({ error: 'Création non confirmée : la base de données est indisponible.' });
      return;
    }
    res.status(201).json({ store });
  });

  router.put('/stores/:id', staffAuthGuard, requireSuperadmin(), requirePermissions('stores.manage'), async (req: AuthenticatedRequest, res) => {
    const store = dbStore.stores.find((s) => s.id === req.params.id);
    if (!store) {
      res.status(404).json({ error: 'Boutique introuvable.' });
      return;
    }
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    if (
      body.status !== undefined &&
      body.status !== 'active' &&
      body.status !== 'inactive' &&
      body.status !== 'suspended'
    ) {
      res.status(400).json({ error: 'Statut de boutique invalide.' });
      return;
    }
    if (body.subscriptionPlan !== undefined) {
      if (
        typeof body.subscriptionPlan !== 'string' ||
        !VALID_SUBSCRIPTION_PLANS.includes(body.subscriptionPlan as SubscriptionPlan)
      ) {
        res.status(400).json({
          error: `Plan d’abonnement invalide. Valeurs autorisées : ${VALID_SUBSCRIPTION_PLANS.join(', ')}.`,
        });
        return;
      }
    }
    if (body.verified !== undefined && typeof body.verified !== 'boolean') {
      res.status(400).json({ error: 'Le champ verified doit être un booléen.' });
      return;
    }
    if (body.published !== undefined && typeof body.published !== 'boolean') {
      res.status(400).json({ error: 'Le champ published doit être un booléen.' });
      return;
    }
    const imageCheck = sanitizeSafeImageUrl(body.image, 500);
    if (!imageCheck.ok) {
      res.status(400).json({ error: imageCheck.error });
      return;
    }

    if (body.status === 'active' || body.status === 'inactive' || body.status === 'suspended') {
      const suspended = body.status === 'suspended' || body.status === 'inactive';
      store.status = suspended ? 'inactive' : 'active';
      store.lifecycle = suspended ? 'SUSPENDUE' : 'ACTIVE';
      if (suspended) store.published = false;
    }
    if (typeof body.verified === 'boolean') store.verified = body.verified;
    if (typeof body.published === 'boolean') {
      store.published = body.published;
      if (store.published) {
        store.status = 'active';
        store.lifecycle = 'ACTIVE';
      } else if (store.lifecycle !== 'SUSPENDUE' && store.lifecycle !== 'ARCHIVEE') {
        store.lifecycle = 'BROUILLON';
      }
    }
    if (typeof body.name === 'string' && body.name.trim()) store.name = sanitizeText(body.name, 140);
    if (typeof body.city === 'string' && body.city.trim()) store.city = sanitizeText(body.city, 100);
    if (typeof body.specialty === 'string' && body.specialty.trim()) store.specialty = sanitizeText(body.specialty, 140);
    if (typeof body.description === 'string') store.description = sanitizeText(body.description, 1000);
    if (imageCheck.url) store.image = imageCheck.url;
    if (typeof body.subscriptionPlan === 'string') {
      const nextPlan = body.subscriptionPlan as SubscriptionPlan;
      store.subscriptionPlan = nextPlan;
      const sub = dbStore.subscriptions.find((s) => s.storeId === store.id);
      if (sub) {
        const cat = getSubscriptionPlanCatalog(nextPlan);
        sub.plan = nextPlan;
        if (cat) {
          sub.monthlyFee = cat.monthlyFee;
          sub.annualFee = cat.annualFee;
          sub.quotaUsers = cat.quotaUsers;
          sub.quotaProducts = cat.quotaProducts;
          sub.quotaSales = cat.quotaSales;
        }
        sub.updatedAt = new Date().toISOString();
      }
    }
    dbStore.addAudit({
      entityType: 'store',
      entityId: store.id,
      action: 'update',
      actorId: req.staffUser!.id,
      actorName: req.staffUser!.name,
      storeId: store.id,
      summary: `Mise à jour gouvernance boutique ${store.name} (${store.status}, ${store.published ? 'publiée' : 'brouillon'})`,
    });
    dbStore.catalogVersion = `v1-${Date.now()}`;
    dbStore.save();
    try {
      await dbStore.flushRemoteSync();
    } catch {
      res.status(503).json({ error: 'Mise à jour non confirmée : la base de données est indisponible.' });
      return;
    }
    res.json({ store });
  });

  router.put('/stores/:id/publish', staffAuthGuard, requireSuperadmin(), requirePermissions('stores.manage'), async (req: AuthenticatedRequest, res) => {
    const store = dbStore.stores.find((s) => s.id === req.params.id);
    if (!store) {
      res.status(404).json({ error: 'Boutique introuvable.' });
      return;
    }
    const nextPublished = !store.published;
    if (nextPublished && (store.lifecycle === 'SUSPENDUE' || store.lifecycle === 'ARCHIVEE' || store.status === 'inactive')) {
      res.status(400).json({ error: 'Impossible de publier une boutique suspendue ou archivée. Réactivez-la d’abord.' });
      return;
    }
    store.published = nextPublished;
    if (store.published) {
      store.status = 'active';
      store.lifecycle = 'ACTIVE';
    } else if (store.lifecycle !== 'SUSPENDUE' && store.lifecycle !== 'ARCHIVEE') {
      store.lifecycle = 'BROUILLON';
    }
    dbStore.addAudit({
      entityType: 'store',
      entityId: store.id,
      action: store.published ? 'publish' : 'unpublish',
      actorId: req.staffUser!.id,
      actorName: req.staffUser!.name,
      storeId: store.id,
      summary: `${store.published ? 'Publication' : 'Dépublication'} boutique ${store.name}`,
    });
    dbStore.catalogVersion = `v1-${Date.now()}`;
    dbStore.save();
    try {
      await dbStore.flushRemoteSync();
    } catch {
      res.status(503).json({ error: 'Publication non confirmée : la base de données est indisponible.' });
      return;
    }
    res.json({ store });
  });

  router.put('/stores/:id/delivery-zones', staffAuthGuard, requireSuperadmin(), requirePermissions('stores.manage'), (req: AuthenticatedRequest, res) => {
    const rawZones = Array.isArray(req.body?.zones) ? req.body.zones : null;
    if (!rawZones) { res.status(400).json({ error: 'Liste de zones requise.' }); return; }
    const zones: DeliveryZone[] = rawZones.map((zone: Record<string, unknown>) => ({
      id: sanitizeText(zone?.id ?? '', 80),
      name: sanitizeText(zone?.name ?? '', 120),
      city: sanitizeText(zone?.city ?? '', 100) || undefined,
      region: sanitizeText(zone?.region ?? '', 100) || undefined,
      serviceMinutes: Number(zone?.serviceMinutes),
      active: zone?.active !== false,
      fallback: Boolean(zone?.fallback),
    }));
    const result = dbStore.setDeliveryZones(req.staffUser!, String(req.params.id), zones);
    if (!result.ok) { res.status(400).json({ error: result.error }); return; }
    res.json(result);
  });

  router.get('/subscriptions', staffAuthGuard, requirePermissions('subscriptions.manage'), (_req, res) => {
    res.json({ subscriptions: dbStore.subscriptions });
  });

  // M03 — Mon abonnement (Admin boutique)
  router.get('/subscriptions/me', staffAuthGuard, (req: AuthenticatedRequest, res) => {
    const subscription = dbStore.getSubscriptionForStaff(req.staffUser!);
    res.json({ subscription: subscription ?? null, catalog: SUBSCRIPTION_PLAN_CATALOG });
  });

  router.post('/subscriptions/me/upgrade', staffAuthGuard, (req: AuthenticatedRequest, res) => {
    const plan = String(req.body?.plan ?? '') as SubscriptionPlan;
    const cycle = req.body?.cycle === 'annual' ? 'annual' : 'monthly';
    if (!VALID_SUBSCRIPTION_PLANS.includes(plan)) {
      res.status(400).json({ error: 'Plan invalide.' });
      return;
    }
    const result = dbStore.upgradeSubscription(req.staffUser!, plan, cycle);
    if (!result.ok) { res.status(400).json({ error: result.error }); return; }
    res.json({ subscription: result.subscription });
  });

  // M03 — Souscription (commande idempotente, prix serveur, consentement)
  router.post('/subscriptions/orders', staffAuthGuard, (req: AuthenticatedRequest, res) => {
    const plan = String(req.body?.plan ?? '') as SubscriptionPlan;
    const cycle = req.body?.cycle === 'annual' ? 'annual' : 'monthly';
    const idempotencyKey = req.headers['idempotency-key'] ? String(req.headers['idempotency-key']) : req.body?.idempotencyKey ? String(req.body.idempotencyKey) : undefined;
    if (!VALID_SUBSCRIPTION_PLANS.includes(plan)) {
      res.status(400).json({ error: 'Plan invalide.' });
      return;
    }
    const result = dbStore.createSubscriptionOrder(req.staffUser!, { plan, cycle, idempotencyKey, consent: req.body?.consent === true });
    if (!result.ok) { res.status(400).json({ error: result.error }); return; }
    res.status(201).json({ order: result.order, subscription: result.subscription });
  });

  // M03 — Consommation des quotas
  router.get('/subscriptions/quotas', staffAuthGuard, (req: AuthenticatedRequest, res) => {
    const storeId = req.staffUser!.storeIds[0];
    if (!storeId) { res.status(404).json({ error: 'Aucune boutique associée.' }); return; }
    res.json({ quota: dbStore.getQuotaUsage(storeId) });
  });

  // M03 — Factures (Admin: sa boutique ; Superadmin: toutes)
  router.get('/subscriptions/invoices', staffAuthGuard, (req: AuthenticatedRequest, res) => {
    const storeId = req.staffUser!.role === 'SUPERADMIN' ? undefined : req.staffUser!.storeIds[0];
    res.json({ invoices: dbStore.listInvoices(storeId) });
  });

  router.get('/subscriptions/invoices/:id', staffAuthGuard, (req: AuthenticatedRequest, res) => {
    const inv = dbStore.getInvoice(String(req.params.id));
    if (!inv) { res.status(404).json({ error: 'Facture introuvable.' }); return; }
    if (req.staffUser!.role !== 'SUPERADMIN' && !req.staffUser!.storeIds.includes(inv.storeId)) {
      res.status(403).json({ error: 'Accès refusé.' });
      return;
    }
    res.json({ invoice: inv, payments: dbStore.listPayments(inv.storeId).filter((p) => p.invoiceId === inv.id), credits: dbStore.listCreditNotes(inv.storeId).filter((c) => c.invoiceId === inv.id) });
  });

  router.post('/subscriptions/invoices/:id/pay', staffAuthGuard, (req: AuthenticatedRequest, res) => {
    const inv = dbStore.getInvoice(String(req.params.id));
    if (!inv) { res.status(404).json({ error: 'Facture introuvable.' }); return; }
    if (req.staffUser!.role !== 'SUPERADMIN' && !req.staffUser!.storeIds.includes(inv.storeId)) {
      res.status(403).json({ error: 'Accès refusé.' });
      return;
    }
    const idempotencyKey = req.headers['idempotency-key'] ? String(req.headers['idempotency-key']) : req.body?.idempotencyKey ? String(req.body.idempotencyKey) : undefined;
    const result = dbStore.payInvoice(req.staffUser!, String(req.params.id), {
      amount: Number(req.body?.amount ?? inv.total),
      method: req.body?.method ? String(req.body.method) : undefined,
      reference: req.body?.reference ? String(req.body.reference) : undefined,
      idempotencyKey,
    });
    if (!result.ok) { res.status(400).json({ error: result.error }); return; }
    res.status(201).json({ payment: result.payment, invoice: result.invoice });
  });

  router.post('/subscriptions/invoices/:id/credit', staffAuthGuard, requirePermissions('subscriptions.manage'), (req: AuthenticatedRequest, res) => {
    const result = dbStore.addCreditNote(req.staffUser!, String(req.params.id), Number(req.body?.amount ?? 0), String(req.body?.reason ?? ''));
    if (!result.ok) { res.status(400).json({ error: result.error }); return; }
    res.status(201).json({ credit: result.credit });
  });

  router.get('/subscriptions/payments', staffAuthGuard, (req: AuthenticatedRequest, res) => {
    const storeId = req.staffUser!.role === 'SUPERADMIN' ? undefined : req.staffUser!.storeIds[0];
    res.json({ payments: dbStore.listPayments(storeId) });
  });

  router.get('/subscriptions/credit-notes', staffAuthGuard, (req: AuthenticatedRequest, res) => {
    const storeId = req.staffUser!.role === 'SUPERADMIN' ? undefined : req.staffUser!.storeIds[0];
    res.json({ credits: dbStore.listCreditNotes(storeId) });
  });

  // M03 — Promotions (Superadmin)
  router.get('/subscriptions/promotions', staffAuthGuard, requirePermissions('subscriptions.manage'), (_req, res) => {
    res.json({ promotions: dbStore.listPromotions() });
  });

  router.post('/subscriptions/promotions', staffAuthGuard, requirePermissions('subscriptions.manage'), (req: AuthenticatedRequest, res) => {
    const result = dbStore.upsertPromotion(req.staffUser!, {
      code: String(req.body?.code ?? ''),
      percent: Number(req.body?.percent ?? 0),
      active: req.body?.active !== false,
      expiresAt: req.body?.expiresAt ? String(req.body.expiresAt) : undefined,
    });
    if (!result.ok) { res.status(400).json({ error: result.error }); return; }
    res.status(201).json({ promotion: result.promotion });
  });

  // M03 — Facturation consolidée exploitant + outbox (Superadmin)
  router.get('/subscriptions/consolidated/:exploitantId', staffAuthGuard, requirePermissions('subscriptions.manage'), (req: AuthenticatedRequest, res) => {
    res.json(dbStore.consolidatedInvoices(String(req.params.exploitantId)));
  });

  router.get('/subscriptions/outbox', staffAuthGuard, requirePermissions('subscriptions.manage'), (_req, res) => {
    res.json({ events: dbStore.listOutbox() });
  });

  // M03 — Webhook prestataire signé HMAC (public, anti-rejeu par eventId)
  router.post('/webhooks/billing/:provider', authWriteLimiter, (req: AuthenticatedRequest, res) => {
    const provider = String(req.params.provider);
    const signature = String(req.headers['x-signature'] ?? '');
    const secret = process.env.BILLING_WEBHOOK_SECRET;
    if (!secret) {
      if (process.env.NODE_ENV === 'production') {
        res.status(503).json({ error: 'Webhooks désactivés (BILLING_WEBHOOK_SECRET manquant).' });
        return;
      }
    }
    const effectiveSecret = secret ?? 'demo-webhook-secret';
    const rawBody = JSON.stringify(req.body ?? {});
    const result = dbStore.handleBillingWebhook(provider, String(req.body?.eventId ?? ''), signature, rawBody, effectiveSecret);
    if (!result.ok) { res.status(401).json({ error: result.error }); return; }
    res.json({ ok: true, duplicate: result.duplicate ?? false });
  });

  // M03 — Génération de facture (Superadmin, pour une boutique)
  router.post('/subscriptions/invoices/generate', staffAuthGuard, requirePermissions('subscriptions.manage'), (req: AuthenticatedRequest, res) => {
    const store = dbStore.getBoutique(String(req.body?.storeId ?? ''));
    if (!store) { res.status(404).json({ error: 'Boutique introuvable.' }); return; }
    const sub = dbStore.subscriptions.find((s) => s.storeId === store.id);
    const catalog = sub ? SUBSCRIPTION_PLAN_CATALOG.find((p) => p.plan === sub.plan) : undefined;
    const amount = Number(req.body?.amount ?? (sub?.cycle === 'annual' ? catalog?.annualFee : catalog?.monthlyFee) ?? 0);
    const invoice = dbStore.createInvoice({ storeId: store.id, storeName: store.name, customerName: String(req.body?.customerName ?? '').trim() || undefined, planLabel: catalog?.label ?? sub?.plan ?? 'Abonnement', amount, period: String(req.body?.period ?? new Date().toISOString().slice(0, 7)) });
    res.status(201).json({ invoice });
  });

  router.post('/subscriptions', staffAuthGuard, requirePermissions('subscriptions.manage'), (req: AuthenticatedRequest, res) => {
    const body = req.body ?? {};
    const storeId = sanitizeText(body.storeId ?? '', 80);
    const store = dbStore.stores.find((s) => s.id === storeId);
    if (!store) {
      res.status(404).json({ error: 'Boutique introuvable.' });
      return;
    }
    if (dbStore.subscriptions.some((s) => s.storeId === store.id)) {
      res.status(400).json({ error: 'Cette boutique possède déjà un abonnement. Modifiez l’abonnement existant.' });
      return;
    }
    const plan: SubscriptionPlan = VALID_SUBSCRIPTION_PLANS.includes(body.plan) ? body.plan : 'essentiel';
    const status = VALID_SUBSCRIPTION_STATUSES.includes(body.status) ? body.status : 'active';
    const catalog = getSubscriptionPlanCatalog(plan);
    const monthlyFee = body.monthlyFee !== undefined && Number.isFinite(Number(body.monthlyFee)) && Number(body.monthlyFee) >= 0
      ? Number(body.monthlyFee)
      : (catalog?.monthlyFee ?? 0);
    const renewalDate = typeof body.renewalDate === 'string' && body.renewalDate.trim()
      ? sanitizeText(body.renewalDate, 40)
      : new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const now = new Date().toISOString();
    const subscription = {
      id: `sub-${crypto.randomUUID().slice(0, 8)}`,
      storeId: store.id,
      storeName: store.name,
      plan,
      monthlyFee,
      annualFee: catalog?.annualFee ?? monthlyFee * 10,
      status,
      renewalDate,
      quotaUsers: catalog?.quotaUsers ?? 1,
      quotaProducts: catalog?.quotaProducts ?? null,
      quotaSales: catalog?.quotaSales ?? null,
      createdAt: now,
      updatedAt: now,
    };
    dbStore.subscriptions.push(subscription);
    store.subscriptionPlan = plan;
    dbStore.addAudit({
      entityType: 'subscription',
      entityId: subscription.id,
      action: 'create',
      actorId: req.staffUser!.id,
      actorName: req.staffUser!.name,
      storeId: store.id,
      summary: `Création abonnement ${plan} (${status}) pour ${store.name}`,
    });
    dbStore.save();
    res.status(201).json({ subscription });
  });

  router.put('/subscriptions/:id', staffAuthGuard, requirePermissions('subscriptions.manage'), (req: AuthenticatedRequest, res) => {
    const idx = dbStore.subscriptions.findIndex((s) => s.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Abonnement introuvable.' });
      return;
    }
    const curr = dbStore.subscriptions[idx];
    const body = req.body ?? {};
    const validPlan =
      VALID_SUBSCRIPTION_PLANS.includes(body.plan) ? body.plan : curr.plan;
    const validStatus =
      VALID_SUBSCRIPTION_STATUSES.includes(body.status)
        ? body.status
        : curr.status;
    const nextFee = body.monthlyFee !== undefined ? Number(body.monthlyFee) : curr.monthlyFee;
    if (!Number.isFinite(nextFee) || nextFee < 0) {
      res.status(400).json({ error: 'Montant mensuel invalide.' });
      return;
    }
    const catalog = getSubscriptionPlanCatalog(validPlan);
    dbStore.subscriptions[idx] = {
      ...curr,
      plan: validPlan,
      status: validStatus,
      monthlyFee: nextFee,
      annualFee: catalog?.annualFee ?? curr.annualFee,
      quotaUsers: catalog?.quotaUsers ?? curr.quotaUsers,
      quotaProducts: catalog?.quotaProducts ?? curr.quotaProducts,
      quotaSales: catalog?.quotaSales ?? curr.quotaSales,
      renewalDate: typeof body.renewalDate === 'string' && body.renewalDate.trim() ? sanitizeText(body.renewalDate, 40) : curr.renewalDate,
      updatedAt: new Date().toISOString(),
    };
    const store = dbStore.stores.find((s) => s.id === curr.storeId);
    if (store) store.subscriptionPlan = validPlan;
    dbStore.addAudit({
      entityType: 'subscription',
      entityId: curr.id,
      action: 'update',
      actorId: req.staffUser!.id,
      actorName: req.staffUser!.name,
      storeId: curr.storeId,
      summary: `Mise à jour abonnement ${curr.storeName} : ${validPlan} (${validStatus})`,
    });
    dbStore.save();
    res.json({ subscription: dbStore.subscriptions[idx] });
  });

  // =========================================================================
  // USERS, REPORTS & AUDIT
  // =========================================================================

  router.get('/users', staffAuthGuard, requirePermissions('users.manage'), (req: AuthenticatedRequest, res) => {
    const actor = req.staffUser!;
    const users = dbStore.staffUsers
      .filter((u) => (actor.role === 'SUPERADMIN' ? true : u.role !== 'SUPERADMIN'))
      .map(sanitizeUser);
    res.json({ users });
  });

  router.post('/users', staffAuthGuard, requirePermissions('users.manage'), async (req: AuthenticatedRequest, res) => {
    const actor = req.staffUser!;
    const body = req.body ?? {};
    const result = dbStore.runAtomic(() => dbStore.createManagedStaffUser(actor, {
      name: body.name,
      email: body.email,
      password: body.password,
      role: body.role,
      storeIds: body.storeIds,
    }));
    if (!result.ok) {
      res.status(result.error.includes('réservé') || result.error.includes('Seul un administrateur') ? 403 : 400).json({ error: result.error });
      return;
    }
    try {
      await dbStore.flushRemoteSync();
    } catch (error) {
      console.error('[staff] Employee account persistence failed:', error);
      res.status(503).json({ error: 'Création non confirmée : la base de données est indisponible.' });
      return;
    }
    res.status(201).json({ user: result.user });
  });

  // M05 — Mise à jour collaborateur (activation/désactivation, rôle, affectations)
  router.patch('/users/:id', staffAuthGuard, requirePermissions('users.manage'), (req: AuthenticatedRequest, res) => {
    const actor = req.staffUser!;
    const target = dbStore.staffUsers.find((u) => u.id === String(req.params.id));
    if (!target) { res.status(404).json({ error: 'Utilisateur introuvable.' }); return; }
    const body = req.body ?? {};
    if (actor.role === 'ADMIN') {
      const isManagedEmployee = target.role === 'MANAGER' || target.role === 'CASHIER';
      const belongsToActor = target.storeIds.some((storeId) => actor.storeIds.includes(storeId));
      const requestedRoleIsEmployee = body.role === undefined || body.role === 'MANAGER' || body.role === 'CASHIER';
      const requestedStoresAreOwned = !Array.isArray(body.storeIds) ||
        (body.storeIds.length > 0 && body.storeIds.every((storeId: unknown) => actor.storeIds.includes(String(storeId))));
      if (!isManagedEmployee || !belongsToActor || !requestedRoleIsEmployee || !requestedStoresAreOwned) {
        res.status(403).json({ error: 'Vous ne pouvez modifier que vos employés et les affecter à vos propres boutiques.' });
        return;
      }
    } else if (actor.role !== 'SUPERADMIN') {
      res.status(403).json({ error: 'Action interdite.' });
      return;
    }
    if (typeof body.active === 'boolean') target.active = body.active;
    if (typeof body.name === 'string' && body.name.trim()) target.name = sanitizeText(body.name, 120);
    if (Array.isArray(body.storeIds)) target.storeIds = body.storeIds.map(String);
    if (typeof body.role === 'string' && ROLE_PERMISSIONS[body.role as keyof typeof ROLE_PERMISSIONS]) {
      target.role = body.role as typeof target.role;
      target.permissions = ROLE_PERMISSIONS[target.role];
    }
    dbStore.addAudit({ entityType: 'user', entityId: target.id, action: 'update', actorId: actor.id, actorName: actor.name, storeId: null, summary: `Mise à jour compte ${target.email} (active=${target.active})` });
    dbStore.save();
    res.json({ user: sanitizeUser(target) });
  });

  // M05 — Import / export personnel
  router.post('/users/import/preview', staffAuthGuard, requirePermissions('users.manage'), (req: AuthenticatedRequest, res) => {
    const rows = Array.isArray(req.body?.rows) ? req.body.rows : [];
    const result = dbStore.importPersonnel(req.staffUser!, rows, false);
    if (!result.ok) { res.status(403).json({ error: result.error }); return; }
    res.json(result);
  });

  router.post('/users/import/commit', staffAuthGuard, requirePermissions('users.manage'), async (req: AuthenticatedRequest, res) => {
    const rows = Array.isArray(req.body?.rows) ? req.body.rows : [];
    const result = dbStore.importPersonnel(req.staffUser!, rows, true);
    if (!result.ok) { res.status(403).json({ error: result.error }); return; }
    try {
      await dbStore.flushRemoteSync();
    } catch (error) {
      console.error('[staff] Employee import persistence failed:', error);
      res.status(503).json({ error: 'Import non confirmé : la base de données est indisponible.' });
      return;
    }
    res.status(201).json(result);
  });

  router.get('/users/export', staffAuthGuard, requirePermissions('users.manage'), (req: AuthenticatedRequest, res) => {
    const storeId = req.staffUser!.role === 'SUPERADMIN' ? undefined : req.staffUser!.storeIds[0];
    const rows = dbStore.exportPersonnel(storeId);
    const escape = (v: string) => `"${String(v).replace(/"/g, '""')}"`;
    const csv = ['name,email,role,active', ...rows.map((r) => [escape(r.name), escape(r.email), escape(r.role), r.active ? 'true' : 'false'].join(','))].join('\n');
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="personnel.csv"');
    res.send(csv);
  });

  router.get('/reports/summary', staffAuthGuard, requirePermissions('reports.view'), (_req, res) => {
    dbStore.releaseExpiredReservations();
    const paidOrders = dbStore.orders.filter((o) => o.paymentStatus === 'paid');
    const revenueTotal = paidOrders.reduce((sum, o) => sum + o.totalAmount, 0);
    const avgBasket = paidOrders.length > 0 ? Math.round(revenueTotal / paidOrders.length) : 0;
    const lowStockCount = dbStore.stock.filter((s) => s.available <= s.alertThreshold).length;
    const activeStores = dbStore.stores.filter((s) => s.status === 'active');
    const avgStoreResponseRate = activeStores.length
      ? Number(
          (
            activeStores.reduce((sum, s) => sum + (s.responseRate ?? 95), 0) / activeStores.length
          ).toFixed(1),
        )
      : 95;
    res.json({
      storesCount: dbStore.stores.length,
      categoriesCount: dbStore.categories.length,
      productsCount: dbStore.products.length,
      variantsCount: dbStore.variants.length,
      ordersCount: dbStore.orders.length,
      customersCount: dbStore.customers.length,
      revenueTotal,
      avgBasket,
      lowStockCount,
      searchAnalytics: dbStore.getSearchAnalyticsSummary(),
      avgStoreResponseRate,
      activeReservationsCount: dbStore.stockReservations.length,
      afterSalesOpenCount: dbStore.afterSalesCases.filter(
        (c) => c.status !== 'resolved' && c.status !== 'rejected',
      ).length,
      b2bRfqsCount: dbStore.b2bRfqs.length,
    });
  });

  router.get('/reports/sales-analytics', staffAuthGuard, requirePermissions('reports.view'), (req: AuthenticatedRequest, res) => {
    const actor = req.staffUser!;
    const isSuperadmin = actor.role === 'SUPERADMIN';
    const rawDays = Number(req.query.days);
    const rangeDays = [7, 14, 30, 90].includes(rawDays) ? rawDays : 30;
    const rawMonths = Number(req.query.months);
    const rangeMonths = [6, 12].includes(rawMonths) ? rawMonths : 12;
    const requestedStoreId = typeof req.query.storeId === 'string' && req.query.storeId.trim()
      ? req.query.storeId.trim()
      : null;

    if (!isSuperadmin && requestedStoreId && !actor.storeIds.includes(requestedStoreId)) {
      res.status(403).json({ error: 'Accès refusé à cette boutique.' });
      return;
    }

    const allowedStoreIds = isSuperadmin
      ? (requestedStoreId ? [requestedStoreId] : null)
      : (requestedStoreId ? [requestedStoreId] : actor.storeIds);
    const allowedSet = allowedStoreIds ? new Set(allowedStoreIds) : null;

    const getOrderScopedAmount = (order: (typeof dbStore.orders)[number]): number | null => {
      if (!allowedSet) return order.totalAmount;
      const allocs = order.storeAllocations.filter((a) => allowedSet.has(a.storeId));
      if (allocs.length === 0) {
        if (order.boutiqueId && allowedSet.has(order.boutiqueId)) return order.totalAmount;
        return null;
      }
      return allocs.reduce((sum, a) => sum + (a.subtotal ?? 0), 0);
    };

    const scopedOrders: Array<{ order: (typeof dbStore.orders)[number]; amount: number }> = [];
    for (const order of dbStore.orders) {
      const amount = getOrderScopedAmount(order);
      if (amount !== null) scopedOrders.push({ order, amount });
    }

    const toDateKey = (date: Date) => {
      const y = date.getFullYear();
      const m = String(date.getMonth() + 1).padStart(2, '0');
      const d = String(date.getDate()).padStart(2, '0');
      return `${y}-${m}-${d}`;
    };
    const toMonthKey = (date: Date) => {
      const y = date.getFullYear();
      const m = String(date.getMonth() + 1).padStart(2, '0');
      return `${y}-${m}`;
    };

    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    // Build daily buckets for the requested window
    const dailyBuckets: Array<{
      dateKey: string;
      label: string;
      fullLabel: string;
      revenue: number;
      grossTotal: number;
      ordersCount: number;
      paidCount: number;
    }> = [];
    const dailyMap = new Map<string, (typeof dailyBuckets)[number]>();
    for (let offset = rangeDays - 1; offset >= 0; offset--) {
      const d = new Date(todayStart);
      d.setDate(todayStart.getDate() - offset);
      const dateKey = toDateKey(d);
      const shortLabel = d
        .toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' })
        .replace('.', '');
      const fullLabel = d.toLocaleDateString('fr-FR', {
        weekday: 'short',
        day: '2-digit',
        month: 'long',
        year: 'numeric',
      });
      const bucket = {
        dateKey,
        label: shortLabel,
        fullLabel: fullLabel.charAt(0).toUpperCase() + fullLabel.slice(1),
        revenue: 0,
        grossTotal: 0,
        ordersCount: 0,
        paidCount: 0,
      };
      dailyBuckets.push(bucket);
      dailyMap.set(dateKey, bucket);
    }

    // Build monthly buckets for the requested window
    const monthlyBuckets: Array<{
      monthKey: string;
      label: string;
      fullLabel: string;
      revenue: number;
      grossTotal: number;
      ordersCount: number;
      paidCount: number;
    }> = [];
    const monthlyMap = new Map<string, (typeof monthlyBuckets)[number]>();
    for (let offset = rangeMonths - 1; offset >= 0; offset--) {
      const d = new Date(now.getFullYear(), now.getMonth() - offset, 1);
      const monthKey = toMonthKey(d);
      const shortMonth = d.toLocaleDateString('fr-FR', { month: 'short' }).replace('.', '');
      const label = shortMonth.charAt(0).toUpperCase() + shortMonth.slice(1);
      const fullLabel = d.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
      const bucket = {
        monthKey,
        label,
        fullLabel: fullLabel.charAt(0).toUpperCase() + fullLabel.slice(1),
        revenue: 0,
        grossTotal: 0,
        ordersCount: 0,
        paidCount: 0,
      };
      monthlyBuckets.push(bucket);
      monthlyMap.set(monthKey, bucket);
    }

    const windowStart = new Date(todayStart);
    windowStart.setDate(todayStart.getDate() - (rangeDays - 1));
    const prevWindowStart = new Date(windowStart);
    prevWindowStart.setDate(windowStart.getDate() - rangeDays);

    let totalRevenue = 0;
    let paidOrdersCount = 0;
    let totalOrdersCount = 0;
    let pendingOrdersCount = 0;
    let cancelledOrdersCount = 0;
    let prevRevenue = 0;

    const storeTotals = new Map<string, { storeId: string; storeName: string; revenue: number; ordersCount: number }>();
    const channelTotals = new Map<'marketplace' | 'pos' | 'b2b', { revenue: number; ordersCount: number }>([
      ['marketplace', { revenue: 0, ordersCount: 0 }],
      ['pos', { revenue: 0, ordersCount: 0 }],
      ['b2b', { revenue: 0, ordersCount: 0 }],
    ]);

    for (const { order, amount } of scopedOrders) {
      const dt = new Date(order.createdAt);
      const validDate = Number.isFinite(dt.getTime());
      const isPaid = order.paymentStatus === 'paid';
      const isCancelled = order.status === 'cancelled' || order.status === 'refunded';
      const isPending = order.status === 'pending' || order.status === 'preparing' || order.status === 'confirmed';

      totalOrdersCount += 1;
      if (isCancelled) cancelledOrdersCount += 1;
      if (isPending) pendingOrdersCount += 1;
      if (isPaid) {
        totalRevenue += amount;
        paidOrdersCount += 1;
      }

      if (validDate) {
        const dayBucket = dailyMap.get(toDateKey(dt));
        if (dayBucket) {
          dayBucket.ordersCount += 1;
          if (!isCancelled) dayBucket.grossTotal += amount;
          if (isPaid) {
            dayBucket.revenue += amount;
            dayBucket.paidCount += 1;
          }
        }
        const monthBucket = monthlyMap.get(toMonthKey(dt));
        if (monthBucket) {
          monthBucket.ordersCount += 1;
          if (!isCancelled) monthBucket.grossTotal += amount;
          if (isPaid) {
            monthBucket.revenue += amount;
            monthBucket.paidCount += 1;
          }
        }
        if (isPaid && dt >= prevWindowStart && dt < windowStart) {
          prevRevenue += amount;
        }
      }

      if (!isCancelled) {
        const ch = (order.source === 'pos' || order.source === 'b2b') ? order.source : 'marketplace';
        const chEntry = channelTotals.get(ch)!;
        chEntry.ordersCount += 1;
        if (isPaid) chEntry.revenue += amount;

        const allocs = allowedSet
          ? order.storeAllocations.filter((a) => allowedSet.has(a.storeId))
          : order.storeAllocations;
        for (const alloc of allocs) {
          const store = dbStore.stores.find((s) => s.id === alloc.storeId);
          const entry = storeTotals.get(alloc.storeId) ?? {
            storeId: alloc.storeId,
            storeName: store?.name ?? alloc.storeName ?? 'Boutique',
            revenue: 0,
            ordersCount: 0,
          };
          entry.ordersCount += 1;
          if (isPaid) entry.revenue += alloc.subtotal ?? 0;
          storeTotals.set(alloc.storeId, entry);
        }
      }
    }

    const currentPeriodRevenue = dailyBuckets.reduce((sum, b) => sum + b.revenue, 0);
    const revenueGrowthPct = prevRevenue > 0
      ? Number((((currentPeriodRevenue - prevRevenue) / prevRevenue) * 100).toFixed(1))
      : null;
    const validDenominator = Math.max(0, totalOrdersCount - cancelledOrdersCount);
    const conversionPaidRate = validDenominator > 0
      ? Math.round((paidOrdersCount / validDenominator) * 100)
      : 0;
    const avgBasket = paidOrdersCount > 0 ? Math.round(totalRevenue / paidOrdersCount) : 0;

    const channelLabels: Record<'marketplace' | 'pos' | 'b2b', string> = {
      marketplace: 'Marketplace',
      pos: 'Caisse (POS)',
      b2b: 'B2B / Devis',
    };

    const availableStores = dbStore.stores
      .filter((s) => isSuperadmin || actor.storeIds.includes(s.id))
      .map((s) => ({ id: s.id, name: s.name }));

    res.json({
      rangeDays,
      rangeMonths,
      storeId: requestedStoreId,
      summary: {
        totalRevenue,
        paidOrdersCount,
        totalOrdersCount,
        pendingOrdersCount,
        cancelledOrdersCount,
        avgBasket,
        conversionPaidRate,
        revenueGrowthPct,
      },
      daily: dailyBuckets,
      monthly: monthlyBuckets,
      byStore: Array.from(storeTotals.values())
        .sort((a, b) => b.revenue - a.revenue || b.ordersCount - a.ordersCount)
        .slice(0, 6),
      byChannel: Array.from(channelTotals.entries()).map(([channel, val]) => ({
        channel,
        label: channelLabels[channel],
        revenue: val.revenue,
        ordersCount: val.ordersCount,
      })),
      availableStores,
    });
  });

  // =========================================================================
  // PROMOTIONS CALENDAR & FLASH SALES (Admin / Superadmin / Manager view)
  // =========================================================================

  router.get('/promotions', staffAuthGuard, requirePermissions('reports.view'), (req: AuthenticatedRequest, res) => {
    const promotions = dbStore.listPromoCampaigns(req.staffUser!);
    res.json({ promotions });
  });

  router.post('/promotions', staffAuthGuard, requirePermissions('settings.edit'), (req: AuthenticatedRequest, res) => {
    const result = dbStore.createPromoCampaign(req.staffUser!, (req.body ?? {}) as Record<string, unknown>);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.status(201).json({ promotion: result.promotion });
  });

  router.put('/promotions/:id', staffAuthGuard, requirePermissions('settings.edit'), (req: AuthenticatedRequest, res) => {
    const result = dbStore.updatePromoCampaign(
      req.staffUser!,
      String(req.params.id),
      (req.body ?? {}) as Record<string, unknown>,
    );
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ promotion: result.promotion });
  });

  router.delete(
    '/promotions/:id',
    staffAuthGuard,
    requirePermissions('settings.edit'),
    (req: AuthenticatedRequest, res) => {
      const result = dbStore.deletePromoCampaign(req.staffUser!, String(req.params.id));
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json({ ok: true });
    },
  );

  router.get('/audit', staffAuthGuard, requirePermissions('reports.view'), (_req, res) => {
    res.json({ logs: dbStore.auditLogs });
  });

  return router;
}

export function createApiApp(): Express {
  const app = express();
  app.disable('x-powered-by');
  app.use('/api/v1', createApiRouter());
  return app;
}
