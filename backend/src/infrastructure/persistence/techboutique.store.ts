import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  calculateCheckoutTotals,
  calculateLoyaltyPointsForAmount,
  calculateVolumeUnitPrice,
  canAccessStore,
  categorySupportsSizes,
  getEffectiveVariantPrice,
  getLoyaltyTierInfo,
  LOYALTY_RATE_AR_PER_POINT,
  normalizeSearchText,
  ROLE_PERMISSIONS,
  sanitizeClientAccount,
  sanitizeCustomer,
  sanitizeUser,
  slugify,
  validateCategoryDeletion,
  validatePromoCampaignDates,
  wouldCreateCategoryCycle,
} from '../../../../shared/rules.ts';
import { buildOtpAuthUrl, generateTotpSecret, verifyTotp } from '../../legacy/security/totp.ts';
import { decryptApplicationSecret, encryptApplicationSecret } from '../../legacy/security/security.ts';
import type {
  AfterSalesCase,
  AttributeDefinition,
  AuditLog,
  B2BMessage,
  B2BQuoteOffer,
  B2BRfqRequest,
  CatalogSnapshot,
  CatalogSetting,
  CatalogImportJob,
  CatalogExportJob,
  SalesChannel,
  BoutiqueSalesChannel,
  Exploitant,
  ExploitantDocument,
  Membership,
  OneTimeToken,
  MfaFactor,
  MessengerConversation,
  MessengerMessage,
  MessengerNotification,
  MessengerParticipant,
  MessengerKind,
  MessengerAttachment,
  LifecycleBlock,
  LifecycleRequest,
  EligibilityCheck,
  Brand,
  BrandRange,
  Category,
  ChannelType,
  ClientAccount,
  ClientNotification,
  ClientSessionRecord,
  ContentReport,
  Customer,
  DeliveryMethod,
  DeliveryTrackingLocation,
  DeliveryVehicle,
  DigitalLibraryEntry,
  DigitalModule,
  DownloadLog,
  FaqItem,
  InventoryLocation,
  LoyaltyTransaction,
  Order,
  OrderFrequency,
  OrderItem,
  OrderStoreAllocation,
  PaymentMethod,
  PaymentRecord,
  PosSession,
  PaymentDestination,
  Product,
  ProductMedia,
  ProductOffer,
  ProductPriceHistory,
  ProductPublication,
  ProductQuestion,
  ProductReview,
  ProductStatus,
  ProductVariant,
  PromoCampaign,
  PromoCampaignKind,
  PublicClientAccount,
  PublicStaffUser,
  QuoteRequest,
  ReturnRequest,
  SearchAnalyticsSummary,
  StaffSessionRecord,
  StaffRole,
  StaffUser,
  StaffMessage,
  StaffAttachment,
  PushSubscription,
  StockLot,
  StockMovement,
  StockRecord,
  StockReservation,
  Store,
  DeliveryZone,
  Shipment,
  ShipmentStatus,
  SubscriptionRecord,
  SubscriptionOrder,
  QuotaUsage,
  SaaSInvoice,
  SaaSPayment,
  CreditNote,
  Promotion,
  OutboxEvent,
  SaaSBillingEventInbox,
  AccessDelegation,
  MediaAsset,
  PaymentRequest,
  CheckoutGroup,
  PaymentAttempt,
  DigitalAsset,
  DigitalEntitlement,
  LearningProgress,
  Delivery,
  SubscriptionPlan,
  SubscriptionStatus,
  SupplierProduct,
  SupportTicket,
} from '../../../../shared/types.ts';
import {
  getSubscriptionPlanCatalog,
  VALID_SUBSCRIPTION_PLANS,
  SUBSCRIPTION_PLAN_CATALOG,
  VALID_SUBSCRIPTION_STATUSES,
} from '../../../../shared/types.ts';
import {
  INITIAL_CATEGORIES,
  INITIAL_OFFERS,
  INITIAL_PRODUCTS,
  INITIAL_STOCK,
  INITIAL_STORES,
  INITIAL_VARIANTS,
  STORE_IMAGES,
  getCatalogProductCover,
} from '../../../../shared/catalog.seed.ts';
import {
  hashPassword,
  setSessionSecretProvider,
  validatePasswordStrength,
  verifyPassword,
} from '../../legacy/security/security.ts';
import { SqlitePersistence } from './sqlite.persistence.ts';
import type { PersistedStoreState } from './sqlite.persistence.ts';
import { PostgresPersistence } from './postgres.persistence.ts';
import { shouldUsePostgres } from './postgres.config.ts';

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function normalizePhone(input: string): string {
  return input.replace(/[^0-9+]/g, '').trim();
}

type SeedMode = 'mock' | 'real' | 'none';

function resolveSeedMode(): SeedMode {
  const configured = process.env.SEED_MODE?.trim().toLowerCase();
  const mode = configured || (process.env.NODE_ENV === 'production' ? 'none' : 'mock');
  if (mode !== 'mock' && mode !== 'real' && mode !== 'none') {
    throw new Error(`SEED_MODE invalide (${mode}). Valeurs autorisées : mock, real, none.`);
  }
  if (process.env.NODE_ENV === 'production' && mode === 'mock') {
    throw new Error('SEED_MODE=mock est interdit en production.');
  }
  return mode;
}

export class TechBoutiqueStore {
  stores: Store[] = clone(INITIAL_STORES);
  categories: Category[] = clone(INITIAL_CATEGORIES);
  products: Product[] = clone(INITIAL_PRODUCTS);
  variants: ProductVariant[] = clone(INITIAL_VARIANTS);
  stock: StockRecord[] = clone(INITIAL_STOCK);
  offers: ProductOffer[] = clone(INITIAL_OFFERS);
  stockMovements: StockMovement[] = [];
  stockReservations: StockReservation[] = [];
  customers: Customer[] = [];
  orders: Order[] = [];
  payments: PaymentRecord[] = [];
  posSessions: PosSession[] = [];
  paymentDestinations: PaymentDestination[] = [];
  staffUsers: StaffUser[] = [];
  staffSessions: StaffSessionRecord[] = [];
  userPreferences: Map<string, Record<string, unknown>> = new Map();
  subscriptions: SubscriptionRecord[] = [];
  subscriptionOrders: SubscriptionOrder[] = [];
  saasInvoices: SaaSInvoice[] = [];
  saasPayments: SaaSPayment[] = [];
  creditNotes: CreditNote[] = [];
  promotions: Promotion[] = [];
  outboxEvents: OutboxEvent[] = [];
  billingInbox: SaaSBillingEventInbox[] = [];
  accessDelegations: AccessDelegation[] = [];
  mediaAssets: (MediaAsset & { contentBase64: string })[] = [];
  paymentRequests: PaymentRequest[] = [];
  checkoutGroups: CheckoutGroup[] = [];
  paymentAttempts: PaymentAttempt[] = [];
  digitalAssets: DigitalAsset[] = [];
  digitalEntitlements: DigitalEntitlement[] = [];
  learningProgress: LearningProgress[] = [];
  deliveries: Delivery[] = [];
  loginAttempts: Map<string, { count: number; lockedUntil?: string }> = new Map();
  auditLogs: AuditLog[] = [];

  // Client & Hybrid B2C/B2B front-office state
  clientAccounts: ClientAccount[] = [];
  clientSessions: ClientSessionRecord[] = [];
  reviews: ProductReview[] = [];
  questions: ProductQuestion[] = [];
  supportTickets: SupportTicket[] = [];
  returnRequests: ReturnRequest[] = [];
  afterSalesCases: AfterSalesCase[] = [];
  contentReports: ContentReport[] = [];
  quoteRequests: QuoteRequest[] = [];
  b2bRfqs: B2BRfqRequest[] = [];
  searchEvents: { query: string; resultsCount: number; createdAt: string }[] = [];
  notifications: ClientNotification[] = [];
  loyaltyTransactions: LoyaltyTransaction[] = [];

  // Catalogue brands (CDC-BRAND)
  brands: Brand[] = [];
  // Catalogue ranges/collections (CDC-RANGE)
  ranges: BrandRange[] = [];
  // Catalogue settings (CDC-CATALOG-SETTINGS)
  catalogSettings: CatalogSetting[] = [];
  // Catalogue import/export (TECH-CATALOG-IMPORT-EXPORT)
  catalogImportJobs: CatalogImportJob[] = [];
  catalogExportJobs: CatalogExportJob[] = [];
  // Sales channels (CDC_CANAUX_VENTE)
  salesChannels: SalesChannel[] = [];
  boutiqueSalesChannels: BoutiqueSalesChannel[] = [];
  exploitants: Exploitant[] = [];
  exploitantDocuments: ExploitantDocument[] = [];
  memberships: Membership[] = [];
  oneTimeTokens: OneTimeToken[] = [];
  mfaFactors: MfaFactor[] = [];
  promoCampaigns: PromoCampaign[] = [];
  staffMessages: StaffMessage[] = [];
  pushSubscriptions: PushSubscription[] = [];
  messengerConversations: MessengerConversation[] = [];
  messengerMessages: MessengerMessage[] = [];
  messengerNotifications: MessengerNotification[] = [];
  lifecycleBlocks: LifecycleBlock[] = [];
  lifecycleRequests: LifecycleRequest[] = [];
  productMedia: ProductMedia[] = [];
  supplierProducts: SupplierProduct[] = [];
  inventoryLocations: InventoryLocation[] = [];
  stockLots: StockLot[] = [];
  priceHistory: ProductPriceHistory[] = [];
  publications: ProductPublication[] = [];
  digitalProgress: Map<string, { completedModuleIds: string[]; lastVideoModuleId?: string; lastPlaybackSeconds?: number }> =
    new Map();
  downloadLogs: DownloadLog[] = [];
  verificationChallenges: Map<
    string,
    { code: string; target: string; type: 'email' | 'phone' | 'reset'; expiresAt: number; attempts: number }
  > = new Map();
  private trackingPollCounts: Map<string, number> = new Map();
  faqItems: FaqItem[] = [];
  /**
   * SQLite exists only for local development and tests. When PostgreSQL is
   * configured, no local database file is opened: PostgreSQL is the sole
   * durable store and these arrays are only the process working set.
   */
  db: SqlitePersistence | null;
  private remotePersistence: PostgresPersistence | null = null;
  private remoteSyncQueued = false;
  private remoteSyncing = false;
  private remoteSyncInFlight: Promise<void> | null = null;
  private remoteSyncFailure: Error | null = null;
  private readonly seedMode: SeedMode;

  catalogVersion = 'v1-initial';
  settings = {
    hideOutOfStock: false,
  };

  constructor(dbPath?: string, options: { postgresOnly?: boolean } = {}) {
    const postgresOnly = !dbPath && (options.postgresOnly ?? shouldUsePostgres());
    this.db = postgresOnly ? null : new SqlitePersistence(dbPath);
    this.seedMode = resolveSeedMode();
    if (this.seedMode !== 'mock') this.clearDefaultCatalogData();
    if (this.db && !dbPath) {
      const sqlite = this.db;
      setSessionSecretProvider(() => sqlite.getOrCreateSessionSecret());
    }
    this.loadFaqCatalog();

    const loaded = this.db?.loadState();
    if (loaded) {
      this.stores = loaded.stores;
      this.categories = loaded.categories;
      this.products = loaded.products;
      this.variants = loaded.variants;
      this.stock = loaded.stock;
      this.offers = loaded.offers;
      this.stockMovements = loaded.stockMovements;
      this.stockReservations = loaded.stockReservations;
      this.customers = loaded.customers;
      this.orders = loaded.orders;
      this.payments = loaded.payments;
this.posSessions = loaded.posSessions;
      this.paymentDestinations = loaded.paymentDestinations ?? [];
      this.staffUsers = loaded.staffUsers;
      this.staffSessions = loaded.staffSessions;
      this.subscriptions = loaded.subscriptions.map((s) =>
        s.status === 'trial' && s.renewalDate === '2026-12-01' && s.trialEndsAt && new Date(s.trialEndsAt) > new Date()
          ? { ...s, renewalDate: s.trialEndsAt.slice(0, 10) }
          : s,
      );
    this.subscriptionOrders = loaded.subscriptionOrders ?? [];
    this.saasInvoices = loaded.saasInvoices ?? [];
    this.saasPayments = loaded.saasPayments ?? [];
    this.creditNotes = loaded.creditNotes ?? [];
    this.promotions = loaded.promotions ?? [];
    this.outboxEvents = loaded.outboxEvents ?? [];
    this.billingInbox = loaded.billingInbox ?? [];
    this.accessDelegations = loaded.accessDelegations ?? [];
    this.mediaAssets = loaded.mediaAssets ?? [];
    this.paymentRequests = loaded.paymentRequests ?? [];
    this.checkoutGroups = loaded.checkoutGroups ?? [];
    this.paymentAttempts = loaded.paymentAttempts ?? [];
    this.digitalAssets = loaded.digitalAssets ?? [];
    this.digitalEntitlements = loaded.digitalEntitlements ?? [];
    this.learningProgress = loaded.learningProgress ?? [];
    this.deliveries = loaded.deliveries ?? [];
      this.subscriptionOrders = loaded.subscriptionOrders ?? [];
    this.saasInvoices = loaded.saasInvoices ?? [];
    this.saasPayments = loaded.saasPayments ?? [];
    this.creditNotes = loaded.creditNotes ?? [];
    this.promotions = loaded.promotions ?? [];
    this.outboxEvents = loaded.outboxEvents ?? [];
    this.billingInbox = loaded.billingInbox ?? [];
    this.accessDelegations = loaded.accessDelegations ?? [];
    this.mediaAssets = loaded.mediaAssets ?? [];
    this.paymentRequests = loaded.paymentRequests ?? [];
    this.checkoutGroups = loaded.checkoutGroups ?? [];
    this.paymentAttempts = loaded.paymentAttempts ?? [];
    this.digitalAssets = loaded.digitalAssets ?? [];
    this.digitalEntitlements = loaded.digitalEntitlements ?? [];
    this.learningProgress = loaded.learningProgress ?? [];
    this.deliveries = loaded.deliveries ?? [];
      this.saasInvoices = loaded.saasInvoices ?? [];
      this.saasPayments = loaded.saasPayments ?? [];
      this.creditNotes = loaded.creditNotes ?? [];
      this.promotions = loaded.promotions ?? [];
      this.outboxEvents = loaded.outboxEvents ?? [];
    this.billingInbox = loaded.billingInbox ?? [];
    this.accessDelegations = loaded.accessDelegations ?? [];
    this.mediaAssets = loaded.mediaAssets ?? [];
    this.paymentRequests = loaded.paymentRequests ?? [];
    this.checkoutGroups = loaded.checkoutGroups ?? [];
    this.paymentAttempts = loaded.paymentAttempts ?? [];
    this.digitalAssets = loaded.digitalAssets ?? [];
    this.digitalEntitlements = loaded.digitalEntitlements ?? [];
    this.learningProgress = loaded.learningProgress ?? [];
    this.deliveries = loaded.deliveries ?? [];
      this.billingInbox = loaded.billingInbox ?? [];
    this.accessDelegations = loaded.accessDelegations ?? [];
    this.mediaAssets = loaded.mediaAssets ?? [];
    this.paymentRequests = loaded.paymentRequests ?? [];
    this.checkoutGroups = loaded.checkoutGroups ?? [];
    this.paymentAttempts = loaded.paymentAttempts ?? [];
    this.digitalAssets = loaded.digitalAssets ?? [];
    this.digitalEntitlements = loaded.digitalEntitlements ?? [];
    this.learningProgress = loaded.learningProgress ?? [];
    this.deliveries = loaded.deliveries ?? [];
      this.accessDelegations = loaded.accessDelegations ?? [];
    this.mediaAssets = loaded.mediaAssets ?? [];
    this.paymentRequests = loaded.paymentRequests ?? [];
    this.checkoutGroups = loaded.checkoutGroups ?? [];
    this.paymentAttempts = loaded.paymentAttempts ?? [];
    this.digitalAssets = loaded.digitalAssets ?? [];
    this.digitalEntitlements = loaded.digitalEntitlements ?? [];
    this.learningProgress = loaded.learningProgress ?? [];
    this.deliveries = loaded.deliveries ?? [];
      this.mediaAssets = loaded.mediaAssets ?? [];
    this.paymentRequests = loaded.paymentRequests ?? [];
    this.checkoutGroups = loaded.checkoutGroups ?? [];
    this.paymentAttempts = loaded.paymentAttempts ?? [];
    this.digitalAssets = loaded.digitalAssets ?? [];
    this.digitalEntitlements = loaded.digitalEntitlements ?? [];
    this.learningProgress = loaded.learningProgress ?? [];
    this.deliveries = loaded.deliveries ?? [];
      this.paymentRequests = loaded.paymentRequests ?? [];
    this.checkoutGroups = loaded.checkoutGroups ?? [];
    this.paymentAttempts = loaded.paymentAttempts ?? [];
    this.digitalAssets = loaded.digitalAssets ?? [];
    this.digitalEntitlements = loaded.digitalEntitlements ?? [];
    this.learningProgress = loaded.learningProgress ?? [];
      this.checkoutGroups = loaded.checkoutGroups ?? [];
      this.paymentAttempts = loaded.paymentAttempts ?? [];
    this.digitalAssets = loaded.digitalAssets ?? [];
    this.digitalEntitlements = loaded.digitalEntitlements ?? [];
    this.learningProgress = loaded.learningProgress ?? [];
      this.digitalAssets = loaded.digitalAssets ?? [];
      this.digitalEntitlements = loaded.digitalEntitlements ?? [];
      this.learningProgress = loaded.learningProgress ?? [];
    this.deliveries = loaded.deliveries ?? [];
      this.deliveries = loaded.deliveries ?? [];
      this.auditLogs = loaded.auditLogs;
      this.clientAccounts = loaded.clientAccounts;
      this.clientSessions = loaded.clientSessions;
      this.reviews = loaded.reviews;
      this.questions = loaded.questions;
      this.supportTickets = loaded.supportTickets;
      this.returnRequests = loaded.returnRequests;
      this.afterSalesCases = loaded.afterSalesCases;
      this.contentReports = loaded.contentReports;
      this.quoteRequests = loaded.quoteRequests;
      this.b2bRfqs = loaded.b2bRfqs;
      this.searchEvents = loaded.searchEvents;
      this.notifications = loaded.notifications;
      this.downloadLogs = loaded.downloadLogs;
      this.loyaltyTransactions = loaded.loyaltyTransactions ?? [];
this.promoCampaigns = loaded.promoCampaigns ?? [];
      this.staffMessages = loaded.staffMessages ?? [];
      this.pushSubscriptions = loaded.pushSubscriptions ?? [];
      this.messengerConversations = loaded.messengerConversations ?? [];
      this.messengerMessages = loaded.messengerMessages ?? [];
      this.messengerNotifications = loaded.messengerNotifications ?? [];
    this.lifecycleBlocks = loaded.lifecycleBlocks ?? [];
    this.lifecycleRequests = loaded.lifecycleRequests ?? [];
      this.lifecycleBlocks = loaded.lifecycleBlocks ?? [];
      this.lifecycleRequests = loaded.lifecycleRequests ?? [];
      this.productMedia = loaded.productMedia ?? [];
      this.supplierProducts = loaded.supplierProducts ?? [];
      this.inventoryLocations = loaded.inventoryLocations ?? [];
      this.stockLots = loaded.stockLots ?? [];
      this.priceHistory = loaded.priceHistory ?? [];
      this.publications = loaded.publications ?? [];
      this.digitalProgress = new Map(loaded.digitalProgress);
      this.trackingPollCounts = new Map(loaded.trackingPollCounts);
      this.catalogVersion = loaded.catalogVersion;
      this.settings = loaded.settings;
      let needsSave = this.reconcileLoyaltyPoints();
      if (this.seedMode === 'real') {
        if (this.reconcileRealStoreData()) needsSave = true;
        if (this.reconcileRealStoreAdmins()) needsSave = true;
      }
      if (this.promoCampaigns.length === 0 && this.seedMode !== 'none') {
        this.seedPromoCampaigns();
        needsSave = true;
      }
      if (needsSave) {
        this.save();
      }
    } else if (this.db) {
      this.initializeFreshState();
      this.save();
    }
    this.ensureCatalogImages();
  }

  /**
   * Falls back to local SQLite when PostgreSQL is configured in the environment
   * (e.g. DATABASE_URL) but unreachable at runtime (such as in sandboxed dev containers).
   */
  fallbackToLocalSqlite(dbPath?: string): void {
    if (this.db) return;
    const sqlite = new SqlitePersistence(dbPath);
    this.db = sqlite;
    if (!dbPath) {
      setSessionSecretProvider(() => sqlite.getOrCreateSessionSecret());
    }
    const loaded = sqlite.loadState();
    if (loaded) {
      this.hydrateFromState(loaded);
      let needsSave = this.reconcileLoyaltyPoints();
      if (this.seedMode === 'real') {
        if (this.reconcileRealStoreData()) needsSave = true;
        if (this.reconcileRealStoreAdmins()) needsSave = true;
      }
      if (this.promoCampaigns.length === 0 && this.seedMode !== 'none') {
        this.seedPromoCampaigns();
        needsSave = true;
      }
      if (needsSave) {
        this.save();
      }
    } else {
      this.initializeFreshState();
      this.save();
    }
    this.ensureCatalogImages();
  }

  private clearDefaultCatalogData(): void {
    this.stores = [];
    this.categories = [];
    this.products = [];
    this.variants = [];
    this.stock = [];
    this.offers = [];
  }

  private initializeFreshState(): void {
    if (this.seedMode === 'mock') {
      this.seedStaffUsers();
      this.seedCustomersAndOrders();
      this.seedSubscriptions();
      this.seedClientFrontOfficeData();
      this.seedHybridB2BAndAfterSales();
      this.seedPromoCampaigns();
      return;
    }

    this.clearDefaultCatalogData();
    this.seedSuperadminOnly();
    if (this.seedMode === 'real') {
      this.seedRealBoutiques();
      this.seedRealCatalog();
      this.seedRealAdmins();
    }
  }

  // Covers are only repaired when they are known demo placeholders. Merchant
  // uploads and production product photography remain untouched.
  ensureCatalogImages(): void {
    const legacyCategoryFallbacks = [
      'photo-1517336714731-489689fd1ca8',
      'photo-1511707171634-5f897ff02aa9',
      'photo-1523381210434-271e8be1f52b',
      'photo-1544197150-b99a580bb7a8',
      'photo-1556909114-f6e7ad7d3136',
      'photo-1596462502278-27bfdc403348',
      'photo-1517649763962-0c623066013b',
      'photo-1516321310764-8d7c20b6b3d7',
    ];
    let changed = false;
    for (const p of this.products) {
      const currentCover = p.images?.[0] ?? '';
      const isDemoPlaceholder =
        !currentCover ||
        currentCover.includes('picsum.photos/') ||
        currentCover.startsWith('/src/assets/images/') ||
        currentCover.includes(encodeURIComponent(`>${p.id}|`)) ||
        legacyCategoryFallbacks.some((imageId) => currentCover.includes(imageId));
      if (!isDemoPlaceholder) continue;
      p.images = [getCatalogProductCover(p.storeId, p.name, p.id)];
      changed = true;
    }
    if (changed) {
      // The browser cache uses this version to know that its product cards must
      // be refreshed; without it, a corrected cover can remain invisible.
      this.bumpVersion();
      this.save();
    }
  }

  // M10 — Regenerate relevant demo covers, one per product family.
  regenerateCatalogImages(): number {
    for (const p of this.products) {
      p.images = [getCatalogProductCover(p.storeId, p.name, p.id)];
    }
    this.bumpVersion();
    this.save();
    return this.products.length;
  }

  // M01 — Seed des vraies boutiques (production, sans démo)
  private seedRealBoutiques(): void {
    const now = new Date().toISOString();
    const renewalDate = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const real: Array<{
      name: string;
      city: string;
      phone: string;
      address: string;
      description: string;
      specialty: string;
      slug: string;
      image: string;
      subscriptionPlan: SubscriptionPlan;
      avgDispatchHours: number;
      openingHours?: string;
    }> = [
      {
        name: 'ModaStyle Fianarantsoa',
        city: 'Fianarantsoa',
        phone: '034 73 777 66',
        address: 'Anjoma Center, Box 12, Fianarantsoa',
        description: 'Vêtements, chaussures, sacs et accessoires de mode pour hommes, femmes et enfants.',
        specialty: 'Vêtements, pantalons, casquettes & accessoires',
        slug: 'modastyle-fianarantsoa',
        image: STORE_IMAGES.modastyle,
        subscriptionPlan: 'professionnel',
        avgDispatchHours: 4,
      },
      {
        name: 'Urban Shoes Analakely',
        city: 'Antananarivo',
        phone: '034 00 000 02',
        address: 'Rue de France, Analakely, Antananarivo',
        description: 'Baskets, chaussures de ville, sandales et accessoires tendance.',
        specialty: 'Chaussures et baskets',
        slug: 'urban-shoes-analakely',
        image: STORE_IMAGES.urbanshoes,
        subscriptionPlan: 'professionnel',
        avgDispatchHours: 3,
      },
      {
        name: 'TechNova Informatique',
        city: 'Fianarantsoa',
        phone: '034 00 000 03',
        address: 'Rue du Commerce, Anjoma, Fianarantsoa',
        description: 'Ordinateurs, imprimantes, claviers, souris, accessoires informatiques et bureautiques.',
        specialty: 'Matériel informatique',
        slug: 'technova-informatique',
        image: STORE_IMAGES.technova,
        subscriptionPlan: 'entreprise',
        avgDispatchHours: 2,
      },
      {
        name: 'InfoConnect Tana',
        city: 'Antananarivo',
        phone: '034 00 000 04',
        address: 'Avenue de l’Indépendance, Analakely, Antananarivo',
        description: 'Routeurs Wi-Fi, équipements réseau, caméras IP, câbles et accessoires.',
        specialty: 'Réseau, routeurs et sécurité',
        slug: 'infoconnect-tana',
        image: STORE_IMAGES.infoconnect,
        subscriptionPlan: 'entreprise',
        avgDispatchHours: 3,
      },
      {
        name: 'DigiMedia Store',
        city: 'Fianarantsoa',
        phone: '034 00 000 05',
        address: 'Ambalapaiso, Fianarantsoa',
        description: 'Livres PDF, ebooks, guides pratiques, supports de formation et documents numériques.',
        specialty: 'Ebooks, documents et contenus numériques',
        slug: 'digimedia-store',
        image: STORE_IMAGES.digimedia,
        subscriptionPlan: 'essentiel',
        avgDispatchHours: 0,
      },
      {
        name: 'MediaLearn Digital',
        city: 'Antananarivo',
        phone: '034 00 000 06',
        address: 'Ankorondrano, Antananarivo',
        description: 'Formations vidéo, cours audio, tutoriels, contenus éducatifs et multimédias.',
        specialty: 'Formations et contenus éducatifs',
        slug: 'medialearn-digital',
        image: STORE_IMAGES.medialearn,
        subscriptionPlan: 'professionnel',
        avgDispatchHours: 0,
      },
      {
        name: 'Techzone IT Solution',
        city: 'Fianarantsoa',
        phone: '+261 34 00 000 00',
        address: 'Anjoma Center, Fianarantsoa',
        description: 'Siège Techzone IT Solution',
        specialty: 'IT',
        slug: 'techzone-it-solution',
        image: STORE_IMAGES.technova,
        subscriptionPlan: 'entreprise',
        avgDispatchHours: 3,
        openingHours: 'Lun - Sam',
      },
    ];
    for (const r of real) {
      let store = this.stores.find((s) => s.slug === r.slug);
      if (!store) {
        store = {
          id: `store-${crypto.randomUUID().slice(0, 8)}`,
          slug: r.slug,
          name: r.name,
          city: r.city,
          specialty: r.specialty,
          description: r.description,
          status: 'active',
          image: r.image,
          subscriptionPlan: r.subscriptionPlan,
          published: true,
          address: r.address,
          phone: r.phone,
          ...(r.openingHours ? { openingHours: r.openingHours } : {}),
          verified: true,
          rating: 4.8,
          responseRate: 98,
          avgDispatchHours: r.avgDispatchHours,
          lifecycle: 'ACTIVE',
          createdAt: now,
        };
        this.stores.push(store);
      }
      if (!this.subscriptions.some((sub) => sub.storeId === store.id)) {
        const planCatalog = getSubscriptionPlanCatalog(store.subscriptionPlan);
        this.subscriptions.push({
          id: `sub-${crypto.randomUUID().slice(0, 8)}`,
          storeId: store.id,
          storeName: store.name,
          plan: store.subscriptionPlan,
          monthlyFee: planCatalog?.monthlyFee ?? 0,
          annualFee: planCatalog?.annualFee ?? 0,
          status: 'active',
          renewalDate,
          quotaUsers: planCatalog?.quotaUsers ?? 1,
          quotaProducts: planCatalog?.quotaProducts ?? null,
          quotaSales: planCatalog?.quotaSales ?? null,
          createdAt: now,
          updatedAt: now,
        });
      }
    }
  }

  private getStoreAdminPreset(slug: string): { id: string; name: string; email: string; password: string } | null {
    const presets: Record<string, { id: string; name: string; email: string; password: string }> = {
      'technova-informatique': {
        id: 'usr-admin-technova',
        name: 'Miora Rakoto (Admin TechNova)',
        email: 'admin.technova@techboutique.mg',
        password: 'AdminNova2026!',
      },
      'infoconnect-tana': {
        id: 'usr-admin-infoconnect',
        name: 'Admin InfoConnect Tana',
        email: 'admin.infoconnect@techboutique.mg',
        password: 'AdminInfo2026!',
      },
      'modastyle-fianarantsoa': {
        id: 'usr-admin-modastyle',
        name: 'Fanja Randria (Admin ModaStyle)',
        email: 'admin.modastyle@techboutique.mg',
        password: 'AdminModa2026!',
      },
      'urban-shoes-analakely': {
        id: 'usr-admin-urbanshoes',
        name: 'Admin Urban Shoes Analakely',
        email: 'admin.urbanshoes@techboutique.mg',
        password: 'AdminUrban2026!',
      },
      'digimedia-store': {
        id: 'usr-admin-digimedia',
        name: 'Admin DigiMedia Store',
        email: 'admin.digimedia@techboutique.mg',
        password: 'AdminDigi2026!',
      },
      'medialearn-digital': {
        id: 'usr-admin-medialearn',
        name: 'Admin MediaLearn Digital',
        email: 'admin.medialearn@techboutique.mg',
        password: 'AdminMedia2026!',
      },
      'techzone-it-solution': {
        id: 'usr-admin-techzone',
        name: 'Admin Techzone IT Solution',
        email: 'admin.techzone-it-solution@techboutique.mg',
        password: 'Admin2026!',
      },
    };
    return presets[slug] ?? null;
  }

  private seedRealAdmins(): void {
    const fallbackPwd = process.env.SEED_SUPERADMIN_PASSWORD ?? 'AdminBoutique2026!';
    for (const s of this.stores) {
      const preset = this.getStoreAdminPreset(s.slug);
      const targetEmail = (preset?.email ?? `admin.${s.slug}@techboutique.mg`).toLowerCase();
      if (this.staffUsers.some((u) => u.email.toLowerCase() === targetEmail)) continue;
      if (this.staffUsers.some((u) => u.role === 'ADMIN' && u.storeIds.includes(s.id))) continue;
      this.staffUsers.push({
        id: preset?.id ?? `usr-${crypto.randomUUID().slice(0, 8)}`,
        name: preset?.name ?? `Admin ${s.name}`,
        email: targetEmail,
        role: 'ADMIN',
        storeIds: [s.id],
        permissions: ROLE_PERMISSIONS.ADMIN,
        active: true,
        passwordHash: hashPassword(preset?.password ?? fallbackPwd),
      });
    }
  }

  private reconcileRealStoreData(): boolean {
    let changed = false;
    const storeImageBySlug: Record<string, string> = {
      'modastyle-fianarantsoa': STORE_IMAGES.modastyle,
      'urban-shoes-analakely': STORE_IMAGES.urbanshoes,
      'technova-informatique': STORE_IMAGES.technova,
      'infoconnect-tana': STORE_IMAGES.infoconnect,
      'digimedia-store': STORE_IMAGES.digimedia,
      'medialearn-digital': STORE_IMAGES.medialearn,
      'techzone-it-solution': STORE_IMAGES.technova,
    };
    const now = new Date().toISOString();
    const renewalDate = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

    // Ensure the 7th official store (Techzone IT Solution) exists even on already-seeded real DBs
    const hasTechzoneStore = this.stores.some(
      (s) =>
        s.slug === 'techzone-it-solution' ||
        s.name.trim().toLowerCase() === 'techzone it solution',
    );
    if (!hasTechzoneStore) {
      this.stores.push({
        id: 'store-techzone-it-solution',
        slug: 'techzone-it-solution',
        name: 'Techzone IT Solution',
        city: 'Fianarantsoa',
        specialty: 'IT',
        description: 'Siège Techzone IT Solution',
        status: 'active',
        image: STORE_IMAGES.technova,
        subscriptionPlan: 'entreprise',
        published: true,
        address: 'Anjoma Center, Fianarantsoa',
        phone: '+261 34 00 000 00',
        openingHours: 'Lun - Sam',
        verified: true,
        rating: 4.8,
        responseRate: 98,
        avgDispatchHours: 3,
        lifecycle: 'ACTIVE',
        createdAt: now,
      });
      changed = true;
    }

    for (const s of this.stores) {
      if (!s.image?.trim() && storeImageBySlug[s.slug]) {
        s.image = storeImageBySlug[s.slug];
        changed = true;
      }
      if (!this.subscriptions.some((sub) => sub.storeId === s.id)) {
        const planCatalog = getSubscriptionPlanCatalog(s.subscriptionPlan);
        this.subscriptions.push({
          id: `sub-${crypto.randomUUID().slice(0, 8)}`,
          storeId: s.id,
          storeName: s.name,
          plan: s.subscriptionPlan,
          monthlyFee: planCatalog?.monthlyFee ?? 0,
          annualFee: planCatalog?.annualFee ?? 0,
          status: 'active',
          renewalDate,
          quotaUsers: planCatalog?.quotaUsers ?? 1,
          quotaProducts: planCatalog?.quotaProducts ?? null,
          quotaSales: planCatalog?.quotaSales ?? null,
          createdAt: now,
          updatedAt: now,
        });
        changed = true;
      }
    }

    const catBannerBySlug: Record<string, string> = {
      mode: STORE_IMAGES.modastyle,
      chaussures: STORE_IMAGES.urbanshoes,
      informatique: STORE_IMAGES.technova,
      reseau: STORE_IMAGES.infoconnect,
      'ebooks-pdf': STORE_IMAGES.digimedia,
      formations: STORE_IMAGES.medialearn,
    };
    for (const c of this.categories) {
      if (!c.bannerUrl?.trim() && catBannerBySlug[c.slug]) {
        c.bannerUrl = catBannerBySlug[c.slug];
        changed = true;
      }
    }

    for (const p of this.products) {
      const store = this.stores.find((s) => s.id === p.storeId);
      if (!store) continue;
      if (!p.published && p.status === 'active' && !this.variants.some((v) => v.productId === p.id)) {
        p.published = true;
        p.marketplaceVisible = true;
        if (!Array.isArray(p.channels) || p.channels.length === 0) {
          p.channels = ['marketplace', 'pos', 'b2b'];
        }
        changed = true;
      }
      if (!this.variants.some((v) => v.productId === p.id)) {
        const variantId = `var-${crypto.randomUUID().slice(0, 8)}`;
        this.variants.push({
          id: variantId,
          productId: p.id,
          storeId: p.storeId,
          sku: `${p.sku || p.id.toUpperCase()}-V1`,
          barcode: `${p.barcode || '200000000000'}1`,
          name: 'Standard',
          color: 'Standard',
          price: p.price,
          status: 'active',
          attributes: {},
        });
        if (p.type === 'physical' && !this.stock.some((st) => st.productId === p.id)) {
          this.stock.push({
            id: `stk-${crypto.randomUUID().slice(0, 8)}`,
            productId: p.id,
            variantId,
            storeId: p.storeId,
            available: 15,
            reserved: 0,
            incoming: 0,
            blocked: 0,
            alertThreshold: 3,
          });
        }
        changed = true;
      }
      if (!this.offers.some((o) => o.productId === p.id)) {
        this.offers.push({
          id: `off-${p.id}`,
          productId: p.id,
          storeId: p.storeId,
          storeName: store.name,
          storeCity: store.city,
          verified: Boolean(store.verified ?? true),
          responseRate: store.responseRate ?? 98,
          price: p.price,
          stock: p.type === 'physical' ? 15 : 999,
          dispatchDays: p.type === 'physical' ? 1 : 0,
          deliveryFee: p.type === 'physical' ? 8000 : 0,
          condition: 'Neuf',
          warranty: p.warranty || 'Garantie boutique 12 mois',
          returnPolicy: p.returnPolicy || 'Retours sous 14 jours',
        });
        changed = true;
      }
    }

    // Ensure Techzone IT Solution categories & attributes (RAM, STOCKAGE, PROCESSEUR, PORTS, RESOLUTION)
    // exist even on already-seeded real databases.
    const findOrCreateCat = (
      matchFn: (c: Category) => boolean,
      fallback: { slug: string; name: string; parentSlug?: string; banner: string },
    ): Category => {
      const existing = this.categories.find(matchFn);
      if (existing) return existing;
      const parent = fallback.parentSlug
        ? this.categories.find((c) => c.slug === fallback.parentSlug)
        : undefined;
      const created: Category = {
        id: `cat-${fallback.slug}`,
        code: fallback.slug,
        slug: fallback.slug,
        name: fallback.name,
        parentId: parent?.id ?? null,
        level: parent ? (parent.level ?? 0) + 1 : 0,
        status: 'active',
        order: this.categories.length + 1,
        description: `${fallback.name} — catalogue Techzone IT Solution`,
        seoTitle: `${fallback.name} | TechBoutique`,
        seoDescription: `Découvrez nos produits ${fallback.name}.`,
        metaTitle: `${fallback.name} | TechBoutique`,
        metaDescription: `${fallback.name} TechBoutique`,
        bannerUrl: fallback.banner,
        showInMenu: true,
        showOnHome: false,
        channels: ['marketplace', 'pos', 'b2b'],
        attributes: [],
        version: 1,
      };
      this.categories.push(created);
      changed = true;
      return created;
    };

    const ensureAttrs = (cat: Category, defs: AttributeDefinition[]): void => {
      if (!Array.isArray(cat.attributes)) {
        cat.attributes = [];
      }
      for (const def of defs) {
        const exists = cat.attributes.some(
          (a) => a.key.toLowerCase() === def.key.toLowerCase(),
        );
        if (!exists) {
          cat.attributes.push({ ...def });
          cat.version = (cat.version ?? 1) + 1;
          changed = true;
        }
      }
    };

    const laptopsCat = findOrCreateCat(
      (c) =>
        c.slug === 'ordinateurs-portables' ||
        c.name.trim().toLowerCase() === 'ordinateurs portables',
      {
        slug: 'ordinateurs-portables',
        name: 'Ordinateurs portables',
        parentSlug: 'informatique',
        banner: STORE_IMAGES.technova,
      },
    );
    ensureAttrs(laptopsCat, [
      {
        key: 'RAM',
        label: 'Mémoire RAM',
        fieldType: 'number',
        unit: 'Go',
        values: ['8 Go', '16 Go', '32 Go', '64 Go'],
        filterable: true,
        comparable: true,
        order: 1,
        storeVisible: true,
      },
      {
        key: 'STOCKAGE',
        label: 'Stockage',
        fieldType: 'number',
        unit: 'Go',
        values: ['256 Go', '512 Go', '1000 Go'],
        filterable: true,
        comparable: false,
        order: 2,
        storeVisible: true,
      },
      {
        key: 'PROCESSEUR',
        label: 'Processeur',
        fieldType: 'text',
        values: [],
        filterable: false,
        comparable: false,
        order: 3,
        storeVisible: true,
      },
    ]);

    const routersCat = findOrCreateCat(
      (c) =>
        c.slug === 'routeurs' ||
        c.slug === 'routeurs-wifi' ||
        c.name.trim().toLowerCase() === 'routeurs' ||
        c.name.trim().toLowerCase() === 'routeurs & wi-fi',
      {
        slug: 'routeurs',
        name: 'Routeurs',
        parentSlug: 'reseau',
        banner: STORE_IMAGES.infoconnect,
      },
    );
    ensureAttrs(routersCat, [
      {
        key: 'PORTS',
        label: 'Nombre de ports',
        fieldType: 'number',
        values: [],
        filterable: false,
        comparable: false,
        order: 1,
        storeVisible: true,
      },
    ]);

    const camerasCat = findOrCreateCat(
      (c) =>
        c.slug === 'cameras' ||
        c.slug === 'cameras-ip-poe' ||
        c.slug === 'securite-videosurveillance' ||
        c.name.trim().toLowerCase() === 'caméras' ||
        c.name.trim().toLowerCase() === 'cameras',
      {
        slug: 'cameras',
        name: 'Caméras',
        parentSlug: 'reseau',
        banner: STORE_IMAGES.infoconnect,
      },
    );
    ensureAttrs(camerasCat, [
      {
        key: 'RESOLUTION',
        label: 'Résolution',
        fieldType: 'number',
        unit: 'MP',
        values: ['2 MP', '4 MP', '8 MP'],
        filterable: true,
        comparable: false,
        order: 1,
        storeVisible: true,
      },
    ]);

    return changed;
  }

  private reconcileRealStoreAdmins(): boolean {
    let changed = false;
    const legacyFallbacks = [
      process.env.SEED_SUPERADMIN_PASSWORD,
      process.env.BOOTSTRAP_SUPERADMIN_PASSWORD,
      'AdminBoutique2026!',
      'SuperAdmin2026!',
    ].filter((v): v is string => Boolean(v && v.trim()));

    for (const s of this.stores) {
      const normalizedName = s.name.trim().toLowerCase();
      const preset =
        this.getStoreAdminPreset(s.slug) ??
        (normalizedName === 'techzone it solution'
          ? this.getStoreAdminPreset('techzone-it-solution')
          : null);
      if (!preset) continue;
      const existingCanonical = this.staffUsers.find(
        (u) => u.email.toLowerCase() === preset.email.toLowerCase(),
      );
      if (existingCanonical) {
        if (!existingCanonical.storeIds.includes(s.id)) {
          existingCanonical.storeIds = [s.id];
          changed = true;
        }
        if (!existingCanonical.active) {
          existingCanonical.active = true;
          changed = true;
        }
        if (existingCanonical.role !== 'ADMIN') {
          existingCanonical.role = 'ADMIN';
          existingCanonical.permissions = ROLE_PERMISSIONS.ADMIN;
          changed = true;
        }
        if (!verifyPassword(preset.password, existingCanonical.passwordHash)) {
          const usesLegacyFallback = legacyFallbacks.some((fallback) =>
            verifyPassword(fallback, existingCanonical.passwordHash),
          );
          if (usesLegacyFallback) {
            existingCanonical.passwordHash = hashPassword(preset.password);
            changed = true;
          }
        }
        continue;
      }
      const legacySlugAdmin = this.staffUsers.find(
        (u) => u.role === 'ADMIN' && u.email.toLowerCase() === `admin.${s.slug}@techboutique.mg`,
      );
      if (legacySlugAdmin) {
        legacySlugAdmin.name = preset.name;
        legacySlugAdmin.email = preset.email;
        legacySlugAdmin.storeIds = [s.id];
        legacySlugAdmin.permissions = ROLE_PERMISSIONS.ADMIN;
        legacySlugAdmin.active = true;
        legacySlugAdmin.passwordHash = hashPassword(preset.password);
        changed = true;
      } else {
        this.staffUsers.push({
          id: preset.id,
          name: preset.name,
          email: preset.email,
          role: 'ADMIN',
          storeIds: [s.id],
          permissions: ROLE_PERMISSIONS.ADMIN,
          active: true,
          passwordHash: hashPassword(preset.password),
        });
        changed = true;
      }
    }
    return changed;
  }

  private seedSuperadminOnly(): void {
    if (this.staffUsers.some((u) => u.role === 'SUPERADMIN')) return;
    if (process.env.NODE_ENV === 'production') {
      this.bootstrapProductionSuperadmin();
      return;
    }
    const email = (
      process.env.SEED_SUPERADMIN_EMAIL?.trim() ||
      process.env.BOOTSTRAP_SUPERADMIN_EMAIL?.trim() ||
      'superadmin@techboutique.mg'
    ).toLowerCase();
    const password =
      process.env.SEED_SUPERADMIN_PASSWORD ||
      process.env.BOOTSTRAP_SUPERADMIN_PASSWORD ||
      'SuperAdmin2026!';
    const name = process.env.BOOTSTRAP_SUPERADMIN_NAME?.trim() || 'Superadmin';
    this.staffUsers.push({
      id: 'usr-superadmin',
      name,
      email,
      role: 'SUPERADMIN',
      storeIds: [],
      permissions: ROLE_PERMISSIONS.SUPERADMIN,
      active: true,
      passwordHash: hashPassword(password),
    });
  }

  // M10 — Reset ciblé du catalogue (boutiques conservées)
  resetCatalog(): { categories: number; products: number } {
    const products = this.products.length;
    const categories = this.categories.length;
    this.products = [];
    this.variants = [];
    this.stock = [];
    this.offers = [];
    this.stockMovements = [];
    this.stockReservations = [];
    this.categories = [];
    this.bumpVersion();
    this.save();
    return { categories, products };
  }

  // M10 — Catalogue réel initial (quelques catégories + produits par boutique)
  seedRealCatalog(): void {
    if (this.products.length > 0) return;
    const now = new Date().toISOString();
    const cat = (name: string, slug: string, bannerUrl: string, parentId: string | null = null): Category => ({
      id: `cat-${crypto.randomUUID().slice(0, 8)}`,
      code: slug,
      slug,
      name,
      parentId,
      level: parentId ? 1 : 0,
      status: 'active',
      order: this.categories.length,
      description: `${name} — sélection vérifiée TechBoutique`,
      seoTitle: `${name} à Madagascar | TechBoutique`,
      seoDescription: `Découvrez les articles ${name} disponibles chez nos boutiques partenaires.`,
      metaTitle: `${name} | TechBoutique`,
      metaDescription: `Catalogue ${name} TechBoutique`,
      bannerUrl,
      showInMenu: true,
      showOnHome: !parentId,
      channels: ['marketplace', 'pos'],
      attributes: [],
    });
    const mode = cat('Mode', 'mode', STORE_IMAGES.modastyle);
    const chaussures = cat('Chaussures', 'chaussures', STORE_IMAGES.urbanshoes, mode.id);
    const info = cat('Informatique', 'informatique', STORE_IMAGES.technova);
    const reseau = cat('Réseau', 'reseau', STORE_IMAGES.infoconnect, info.id);
    const ebooks = cat('Ebooks & PDF', 'ebooks', STORE_IMAGES.digimedia);
    const formations = cat('Formations', 'formations', STORE_IMAGES.medialearn);
    this.categories.push(mode, chaussures, info, reseau, ebooks, formations);

    const storeBySlug = (slug: string) => this.stores.find((s) => s.slug === slug);
    let prodIdx = 1;
    const make = (
      storeSlug: string,
      name: string,
      categoryId: string,
      price: number,
      brand: string,
      image: string,
      type: 'physical' | 'digital',
      variantsSpec: Array<{ name: string; color?: string; size?: string; storage?: string; ram?: string; price?: number }>,
    ) => {
      const store = storeBySlug(storeSlug);
      if (!store) return;
      const productId = `prod-${crypto.randomUUID().slice(0, 8)}`;
      const skuBase = `TB-${storeSlug.slice(0, 4).toUpperCase()}-${String(prodIdx).padStart(3, '0')}`;
      const product: Product = {
        id: productId,
        storeId: store.id,
        categoryId,
        reference: `REF-REAL-${String(prodIdx).padStart(4, '0')}`,
        sku: skuBase,
        barcode: `200000${String(prodIdx).padStart(7, '0')}`,
        name,
        brand,
        shortDescription: `${name} · ${brand} · ${store.name}`,
        description: `${name} distribué par ${store.name} (${store.city}). Produit vérifié prêt à être commandé.`,
        type,
        price,
        tvaRate: 20,
        status: 'active',
        published: true,
        marketplaceVisible: true,
        channels: ['marketplace', 'pos', 'b2b'],
        images: [image],
        attributes: { marque: brand },
        isNew: true,
        isRecommended: true,
        rating: 4.8,
        reviewCount: 4,
        salesCount: 8,
        warranty: type === 'physical' ? 'Garantie boutique 12 mois' : 'Accès à vie & mises à jour incluses',
        returnPolicy: type === 'physical' ? 'Retours acceptés sous 14 jours' : 'Support technique inclus',
        deliveryEstimate: type === 'physical' ? 'Livraison 24h - 48h' : 'Accès immédiat après paiement',
        createdAt: now,
        updatedAt: now,
      };
      this.products.push(product);

      variantsSpec.forEach((vSpec, idx) => {
        const variantId = `var-${crypto.randomUUID().slice(0, 8)}`;
        const varPrice = vSpec.price ?? price;
        const variant: ProductVariant = {
          id: variantId,
          productId,
          storeId: store.id,
          sku: `${skuBase}-V${idx + 1}`,
          barcode: `200000${String(prodIdx).padStart(5, '0')}${String(idx + 1).padStart(2, '0')}`,
          name: vSpec.name,
          color: vSpec.color || 'Standard',
          size: vSpec.size,
          storage: vSpec.storage,
          ram: vSpec.ram,
          price: varPrice,
          status: 'active',
          attributes: {
            ...(vSpec.color ? { couleur: vSpec.color } : {}),
            ...(vSpec.size ? { taille: vSpec.size } : {}),
            ...(vSpec.storage ? { stockage: vSpec.storage } : {}),
            ...(vSpec.ram ? { ram: vSpec.ram } : {}),
          },
        };
        this.variants.push(variant);

        if (type === 'physical') {
          this.stock.push({
            id: `stk-${crypto.randomUUID().slice(0, 8)}`,
            productId,
            variantId,
            storeId: store.id,
            available: 15,
            reserved: 0,
            incoming: 0,
            blocked: 0,
            alertThreshold: 3,
          });
        }
      });

      this.offers.push({
        id: `off-${productId}`,
        productId,
        storeId: store.id,
        storeName: store.name,
        storeCity: store.city,
        verified: Boolean(store.verified ?? true),
        responseRate: store.responseRate ?? 98,
        price,
        stock: type === 'physical' ? 15 * variantsSpec.length : 999,
        dispatchDays: type === 'physical' ? 1 : 0,
        deliveryFee: type === 'physical' ? 8000 : 0,
        condition: 'Neuf',
        warranty: product.warranty || 'Garantie boutique 12 mois',
        returnPolicy: product.returnPolicy || 'Retours sous 14 jours',
      });
      prodIdx++;
    };

    make('modastyle-fianarantsoa', 'T-shirt coton premium', mode.id, 15000, 'ModaStyle', getCatalogProductCover('store-modastyle', 'T-shirt coton premium'), 'physical', [
      { name: 'Blanc · Taille M', color: 'Blanc', size: 'M' },
      { name: 'Noir · Taille L', color: 'Noir', size: 'L' },
    ]);
    make('modastyle-fianarantsoa', 'Sac à main cuir', mode.id, 45000, 'ModaStyle', getCatalogProductCover('store-modastyle', 'Sac à main cuir'), 'physical', [
      { name: 'Cognac · Standard', color: 'Cognac' },
    ]);
    make('urban-shoes-analakely', 'Baskets running', chaussures.id, 89000, 'Urban', getCatalogProductCover('store-urbanshoes', 'Baskets running'), 'physical', [
      { name: 'Noir Mat · Pointure 41', color: 'Noir Mat', size: '41' },
      { name: 'Blanc Cassé · Pointure 42', color: 'Blanc Cassé', size: '42' },
    ]);
    make('urban-shoes-analakely', 'Sandales été', chaussures.id, 25000, 'Urban', getCatalogProductCover('store-urbanshoes', 'Sandales été'), 'physical', [
      { name: 'Cognac · Pointure 40', color: 'Cognac', size: '40' },
    ]);
    make('technova-informatique', 'Ordinateur portable 14 pouces', info.id, 1200000, 'TechNova', getCatalogProductCover('store-technova', 'Ordinateur portable 14 pouces'), 'physical', [
      { name: 'Gris Sidéral · 16 Go · 512 Go SSD', color: 'Gris Sidéral', ram: '16 Go', storage: '512 Go SSD' },
    ]);
    make('technova-informatique', 'Imprimante laser', info.id, 350000, 'TechNova', getCatalogProductCover('store-technova', 'Imprimante laser'), 'physical', [
      { name: 'Blanc · Réseau Wi-Fi', color: 'Blanc' },
    ]);
    make('infoconnect-tana', 'Routeur Wi-Fi 6', reseau.id, 180000, 'InfoConnect', getCatalogProductCover('store-infoconnect', 'Routeur Wi-Fi 6'), 'physical', [
      { name: 'Noir Graphite · AX3000', color: 'Noir Graphite' },
    ]);
    make('infoconnect-tana', 'Caméra IP 1080p', reseau.id, 95000, 'InfoConnect', getCatalogProductCover('store-infoconnect', 'Caméra IP 1080p'), 'physical', [
      { name: 'Blanc · PoE Intérieur/Extérieur', color: 'Blanc' },
    ]);
    make('digimedia-store', 'Guide PDF Marketing', ebooks.id, 5000, 'DigiMedia', getCatalogProductCover('store-digimedia', 'Guide PDF Marketing'), 'digital', [
      { name: 'Édition PDF Interactive', color: 'PDF' },
    ]);
    make('medialearn-digital', 'Formation vidéo complète', formations.id, 75000, 'MediaLearn', getCatalogProductCover('store-medialearn', 'Formation vidéo complète'), 'digital', [
      { name: 'Accès Vidéo HD + Certificat', color: 'HD' },
    ]);
    this.bumpVersion();
    this.save();
  }

  get databaseMode(): 'sqlite-memory' | 'sqlite-persistent' | 'postgres-pending' | 'postgres' {
    if (this.remotePersistence) return 'postgres';
    if (!this.db) return 'postgres-pending';
    return this.db.isMemory ? 'sqlite-memory' : 'sqlite-persistent';
  }

  buildPersistedState(): PersistedStoreState {
    return {
      catalogVersion: this.catalogVersion,
      settings: this.settings,
      stores: this.stores,
      categories: this.categories,
      products: this.products,
      variants: this.variants,
      stock: this.stock,
      offers: this.offers,
      stockMovements: this.stockMovements,
      stockReservations: this.stockReservations,
      customers: this.customers,
      orders: this.orders,
      payments: this.payments,
      posSessions: this.posSessions,
      paymentDestinations: this.paymentDestinations,
      staffUsers: this.staffUsers,
      staffSessions: this.staffSessions,
      subscriptions: this.subscriptions,
      subscriptionOrders: this.subscriptionOrders,
      saasInvoices: this.saasInvoices,
      saasPayments: this.saasPayments,
      creditNotes: this.creditNotes,
      promotions: this.promotions,
      outboxEvents: this.outboxEvents,
      billingInbox: this.billingInbox,
      accessDelegations: this.accessDelegations,
      mediaAssets: this.mediaAssets,
      paymentRequests: this.paymentRequests,
      checkoutGroups: this.checkoutGroups,
      paymentAttempts: this.paymentAttempts,
      digitalAssets: this.digitalAssets,
      digitalEntitlements: this.digitalEntitlements,
      learningProgress: this.learningProgress,
      deliveries: this.deliveries,
      auditLogs: this.auditLogs,
      clientAccounts: this.clientAccounts,
      clientSessions: this.clientSessions,
      reviews: this.reviews,
      questions: this.questions,
      supportTickets: this.supportTickets,
      returnRequests: this.returnRequests,
      afterSalesCases: this.afterSalesCases,
      contentReports: this.contentReports,
      quoteRequests: this.quoteRequests,
      b2bRfqs: this.b2bRfqs,
      searchEvents: this.searchEvents,
      notifications: this.notifications,
      downloadLogs: this.downloadLogs,
      loyaltyTransactions: this.loyaltyTransactions,
      promoCampaigns: this.promoCampaigns,
      staffMessages: this.staffMessages,
      pushSubscriptions: this.pushSubscriptions,
      messengerConversations: this.messengerConversations,
      messengerMessages: this.messengerMessages,
      messengerNotifications: this.messengerNotifications,
      lifecycleBlocks: this.lifecycleBlocks,
      lifecycleRequests: this.lifecycleRequests,
      productMedia: this.productMedia,
      supplierProducts: this.supplierProducts,
      inventoryLocations: this.inventoryLocations,
      stockLots: this.stockLots,
      priceHistory: this.priceHistory,
      publications: this.publications,
      digitalProgress: Array.from(this.digitalProgress.entries()),
      trackingPollCounts: Array.from(this.trackingPollCounts.entries()),
    };
  }

  save(): void {
    const state = this.buildPersistedState();
    this.db?.saveState(state);
    this.enqueueRemoteSync(state);
  }

  /**
   * Attaches a PostgreSQL persistence backend. Called once at boot when PG is
   * configured. Loads durable PG state if present (hydrate), otherwise seeds PG
   * from the current working state. All subsequent save() calls mirror to PG
   * inside a single ACID transaction.
   */
  async attachPostgres(persistence: PostgresPersistence, options: { preferRemote?: boolean } = {}): Promise<void> {
    await persistence.initialize();
    const remote = await persistence.loadState();
    this.remotePersistence = persistence;
    if (remote && options.preferRemote !== false) {
      this.hydrateFromState(remote);
      // Never alter an existing production database merely because an API
      // process starts. Catalog image repair remains an explicit, audited
      // administration action; implicit boot-time writes can overwrite a
      // concurrent update and invalidate active sessions/messages.
    } else {
      if (!remote && !this.db) this.initializeFreshState();
      // Initialisation explicite : ne pas masquer une erreur d'écriture.
      await persistence.saveState(this.buildPersistedState());
    }
  }

  private hydrateFromState(loaded: PersistedStoreState): void {
    this.stores = loaded.stores;
    this.categories = loaded.categories;
    this.products = loaded.products;
    this.variants = loaded.variants;
    this.stock = loaded.stock;
    this.offers = loaded.offers;
    this.stockMovements = loaded.stockMovements;
    this.stockReservations = loaded.stockReservations;
    this.customers = loaded.customers;
    this.orders = loaded.orders;
    this.payments = loaded.payments;
this.posSessions = loaded.posSessions;
    this.paymentDestinations = loaded.paymentDestinations ?? [];
    this.staffUsers = loaded.staffUsers;
    this.staffSessions = loaded.staffSessions;
    this.subscriptions = loaded.subscriptions;
    this.subscriptionOrders = loaded.subscriptionOrders ?? [];
    this.saasInvoices = loaded.saasInvoices ?? [];
    this.saasPayments = loaded.saasPayments ?? [];
    this.creditNotes = loaded.creditNotes ?? [];
    this.promotions = loaded.promotions ?? [];
    this.outboxEvents = loaded.outboxEvents ?? [];
    this.billingInbox = loaded.billingInbox ?? [];
    this.accessDelegations = loaded.accessDelegations ?? [];
    this.mediaAssets = loaded.mediaAssets ?? [];
    this.paymentRequests = loaded.paymentRequests ?? [];
    this.checkoutGroups = loaded.checkoutGroups ?? [];
    this.paymentAttempts = loaded.paymentAttempts ?? [];
    this.digitalAssets = loaded.digitalAssets ?? [];
    this.digitalEntitlements = loaded.digitalEntitlements ?? [];
    this.learningProgress = loaded.learningProgress ?? [];
    this.deliveries = loaded.deliveries ?? [];
    this.auditLogs = loaded.auditLogs;
    this.clientAccounts = loaded.clientAccounts;
    this.clientSessions = loaded.clientSessions;
    this.reviews = loaded.reviews;
    this.questions = loaded.questions;
    this.supportTickets = loaded.supportTickets;
    this.returnRequests = loaded.returnRequests;
    this.afterSalesCases = loaded.afterSalesCases;
    this.contentReports = loaded.contentReports;
    this.quoteRequests = loaded.quoteRequests;
    this.b2bRfqs = loaded.b2bRfqs;
    this.searchEvents = loaded.searchEvents;
    this.notifications = loaded.notifications;
    this.downloadLogs = loaded.downloadLogs;
    this.loyaltyTransactions = loaded.loyaltyTransactions ?? [];
    this.promoCampaigns = loaded.promoCampaigns ?? [];
    this.staffMessages = loaded.staffMessages ?? [];
    this.pushSubscriptions = loaded.pushSubscriptions ?? [];
    this.messengerConversations = loaded.messengerConversations ?? [];
    this.messengerMessages = loaded.messengerMessages ?? [];
    this.messengerNotifications = loaded.messengerNotifications ?? [];
    this.lifecycleBlocks = loaded.lifecycleBlocks ?? [];
    this.lifecycleRequests = loaded.lifecycleRequests ?? [];
    this.productMedia = loaded.productMedia ?? [];
    this.supplierProducts = loaded.supplierProducts ?? [];
    this.inventoryLocations = loaded.inventoryLocations ?? [];
    this.stockLots = loaded.stockLots ?? [];
    this.priceHistory = loaded.priceHistory ?? [];
    this.publications = loaded.publications ?? [];
    this.digitalProgress = new Map(loaded.digitalProgress);
    this.trackingPollCounts = new Map(loaded.trackingPollCounts);
    this.catalogVersion = loaded.catalogVersion;
    this.settings = loaded.settings;
  }

  private enqueueRemoteSync(state: PersistedStoreState): void {
    if (!this.remotePersistence) return;
    this.remoteSyncQueued = true;
    if (this.remoteSyncInFlight) return;
    this.remoteSyncInFlight = this.flushRemoteSyncLoop(state);
  }

  private async flushRemoteSyncLoop(initialState: PersistedStoreState): Promise<void> {
    let state = initialState;
    while (this.remoteSyncQueued && this.remotePersistence) {
      this.remoteSyncQueued = false;
      this.remoteSyncing = true;
      try {
        await this.remotePersistence.saveState(state);
        this.remoteSyncFailure = null;
      } catch (error) {
        this.remoteSyncFailure = error instanceof Error ? error : new Error(String(error));
        console.error('[PostgresPersistence] saveState failed:', this.remoteSyncFailure);
        this.remoteSyncQueued = true;
        break;
      } finally {
        this.remoteSyncing = false;
      }
      state = this.buildPersistedState();
    }
    this.remoteSyncInFlight = null;
  }

  /** Awaits any pending PostgreSQL mirror write (for graceful shutdown). */
  async flushRemoteSync(): Promise<void> {
    if (this.remoteSyncInFlight) {
      await this.remoteSyncInFlight;
    }
    if (this.remoteSyncFailure) throw this.remoteSyncFailure;
  }

  /**
   * Atomic execution guard. Snapshots the mutable in-memory state, runs `fn`,
   * and on success persists once (single ACID transaction to SQLite + PG mirror).
   * If `fn` throws, the snapshot is restored so stock/order/payment mutations
   * never leave partial state behind (rollback semantics for the working store).
   */
  runAtomic<T>(fn: () => T): T {
    const snapshot = this.snapshotState();
    try {
      const result = fn();
      this.save();
      return result;
    } catch (error) {
      this.restoreState(snapshot);
      throw error;
    }
  }

  private snapshotState(): PersistedStoreState {
    return clone(this.buildPersistedState());
  }

  private restoreState(snapshot: PersistedStoreState): void {
    this.hydrateFromState(snapshot);
  }

  async closeRemote(): Promise<void> {
    await this.flushRemoteSync();
    if (this.remotePersistence) {
      await this.remotePersistence.close();
      this.remotePersistence = null;
    }
  }

  private bumpVersion(): void {
    this.catalogVersion = `v1-${Date.now()}`;
  }

  private seedStaffUsers(): void {
    if (process.env.NODE_ENV === 'production') {
      this.bootstrapProductionSuperadmin();
      return;
    }
    // Passwords are only used as scrypt hashes for demo authentication; never returned in API responses.
    this.staffUsers = [
      {
        id: 'usr-superadmin',
        name: 'Hery Rasolofo (Superadmin)',
        email: (
          process.env.SEED_SUPERADMIN_EMAIL?.trim() ||
          process.env.BOOTSTRAP_SUPERADMIN_EMAIL?.trim() ||
          'superadmin@techboutique.mg'
        ).toLowerCase(),
        role: 'SUPERADMIN',
        storeIds: this.stores.map((s) => s.id),
        permissions: ROLE_PERMISSIONS.SUPERADMIN,
        active: true,
        passwordHash: hashPassword(
          process.env.SEED_SUPERADMIN_PASSWORD ||
          process.env.BOOTSTRAP_SUPERADMIN_PASSWORD ||
          'SuperAdmin2026!',
        ),
      },
      {
        id: 'usr-admin-technova',
        name: 'Miora Rakoto (Admin TechNova)',
        email: 'admin.technova@techboutique.mg',
        role: 'ADMIN',
        storeIds: ['store-technova'],
        permissions: ROLE_PERMISSIONS.ADMIN,
        active: true,
        passwordHash: hashPassword('AdminNova2026!'),
      },
      {
        id: 'usr-admin-infoconnect',
        name: 'Admin InfoConnect Tana',
        email: 'admin.infoconnect@techboutique.mg',
        role: 'ADMIN',
        storeIds: ['store-infoconnect'],
        permissions: ROLE_PERMISSIONS.ADMIN,
        active: true,
        passwordHash: hashPassword('AdminInfo2026!'),
      },
      {
        id: 'usr-admin-modastyle',
        name: 'Fanja Randria (Admin ModaStyle)',
        email: 'admin.modastyle@techboutique.mg',
        role: 'ADMIN',
        storeIds: ['store-modastyle'],
        permissions: ROLE_PERMISSIONS.ADMIN,
        active: true,
        passwordHash: hashPassword('AdminModa2026!'),
      },
      {
        id: 'usr-admin-urbanshoes',
        name: 'Admin Urban Shoes Analakely',
        email: 'admin.urbanshoes@techboutique.mg',
        role: 'ADMIN',
        storeIds: ['store-urbanshoes'],
        permissions: ROLE_PERMISSIONS.ADMIN,
        active: true,
        passwordHash: hashPassword('AdminUrban2026!'),
      },
      {
        id: 'usr-admin-digimedia',
        name: 'Admin DigiMedia Store',
        email: 'admin.digimedia@techboutique.mg',
        role: 'ADMIN',
        storeIds: ['store-digimedia'],
        permissions: ROLE_PERMISSIONS.ADMIN,
        active: true,
        passwordHash: hashPassword('AdminDigi2026!'),
      },
      {
        id: 'usr-admin-medialearn',
        name: 'Admin MediaLearn Digital',
        email: 'admin.medialearn@techboutique.mg',
        role: 'ADMIN',
        storeIds: ['store-medialearn'],
        permissions: ROLE_PERMISSIONS.ADMIN,
        active: true,
        passwordHash: hashPassword('AdminMedia2026!'),
      },
      {
        id: 'usr-manager',
        name: 'Tiana Rajaona (Manager)',
        email: 'manager@techboutique.mg',
        role: 'MANAGER',
        storeIds: ['store-technova', 'store-modastyle', 'store-urbanshoes'],
        permissions: ROLE_PERMISSIONS.MANAGER,
        active: true,
        passwordHash: hashPassword('Manager2026!'),
      },
      {
        id: 'usr-cashier',
        name: 'Lova Andriana (Caissier POS)',
        email: 'caissier@techboutique.mg',
        role: 'CASHIER',
        storeIds: ['store-technova', 'store-urbanshoes'],
        permissions: ROLE_PERMISSIONS.CASHIER,
        active: true,
        passwordHash: hashPassword('Caissier2026!'),
      },
    ];
  }

  /**
   * Production has no seeded credentials. The very first privileged account is
   * supplied by deployment secrets and then persisted in the configured DB.
   * All later ADMIN accounts are created by this superadmin from the dashboard.
   */
  private bootstrapProductionSuperadmin(): void {
    const email = process.env.BOOTSTRAP_SUPERADMIN_EMAIL?.trim().toLowerCase() ?? '';
    const password = process.env.BOOTSTRAP_SUPERADMIN_PASSWORD ?? '';
    const name = process.env.BOOTSTRAP_SUPERADMIN_NAME?.trim().slice(0, 120) || 'Superadmin TechBoutique';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new Error('BOOTSTRAP_SUPERADMIN_EMAIL doit contenir une adresse email valide en production.');
    }
    const passwordCheck = validatePasswordStrength(password);
    if (!passwordCheck.ok || password.length < 12) {
      throw new Error('BOOTSTRAP_SUPERADMIN_PASSWORD doit contenir au moins 12 caractères, avec lettres et chiffres.');
    }
    this.staffUsers = [{
      id: `usr-${crypto.randomUUID().slice(0, 8)}`,
      name,
      email,
      role: 'SUPERADMIN',
      storeIds: this.stores.map((store) => store.id),
      permissions: ROLE_PERMISSIONS.SUPERADMIN,
      active: true,
      passwordHash: hashPassword(password),
    }];
  }

  private seedCustomersAndOrders(): void {
    this.customers = [
      {
        id: 'cust-001',
        type: 'individual',
        name: 'Andry Rakotomalala',
        email: 'andry.rakoto@example.mg',
        phone: '+261 34 12 456 78',
        addresses: [
          {
            id: 'addr-001',
            label: 'Domicile Analakely',
            street: 'Lot II M 45 Avenue de l’Indépendance',
            city: 'Antananarivo',
            postalCode: '101',
            isDefault: true,
          },
          {
            id: 'addr-001b',
            label: 'Bureau Ankorondrano',
            street: 'Immeuble Ny Havana Box 12',
            city: 'Antananarivo',
            postalCode: '101',
            isDefault: false,
            isBilling: true,
          },
        ],
        storeIds: ['store-technova', 'store-urbanshoes', 'store-digimedia', 'store-medialearn'],
        status: 'active',
        notes: 'Client régulier matériel informatique et formations.',
        creditBalance: 0,
        totalSpent: 1250000,
        orderCount: 2,
        createdAt: '2026-02-01T09:00:00.000Z',
      },
      {
        id: 'cust-002',
        type: 'business',
        name: 'Cabinet Horizon Conseil SARL',
        email: 'achats@horizon-conseil.mg',
        phone: '+261 32 88 210 15',
        addresses: [
          {
            id: 'addr-002',
            label: 'Siège Ivandry',
            street: 'Immeuble Galaxie Bureau 3B',
            city: 'Antananarivo',
            postalCode: '101',
            isDefault: true,
          },
          {
            id: 'addr-003',
            label: 'Agence Fianarantsoa',
            street: 'Rue Rainandriamampandry 18',
            city: 'Fianarantsoa',
            postalCode: '301',
            isDefault: false,
          },
        ],
        storeIds: ['store-technova', 'store-infoconnect', 'store-medialearn'],
        status: 'active',
        notes: 'Facturation entreprise avec TVA 20%.',
        creditBalance: 450000,
        totalSpent: 4820000,
        orderCount: 4,
        createdAt: '2026-01-25T10:30:00.000Z',
      },
      {
        id: 'cust-003',
        type: 'individual',
        name: 'Soa Razafindrabe',
        email: 'soa.razaf@example.mg',
        phone: '+261 33 71 904 22',
        addresses: [
          {
            id: 'addr-004',
            label: 'Fianarantsoa Centre',
            street: 'Quartier Tsianolondroa 12',
            city: 'Fianarantsoa',
            postalCode: '301',
            isDefault: true,
          },
        ],
        storeIds: ['store-modastyle', 'store-digimedia'],
        status: 'active',
        notes: 'Préfère le retrait en boutique ModaStyle.',
        creditBalance: 0,
        totalSpent: 315000,
        orderCount: 1,
        createdAt: '2026-02-14T14:20:00.000Z',
      },
    ];

    this.posSessions = [
      {
        id: 'pos-sess-001',
        storeId: 'store-technova',
        cashierId: 'usr-cashier',
        cashierName: 'Lova Andriana (Caissier POS)',
        openedAt: new Date().toISOString(),
        closedAt: null,
        openingFloat: 200000,
        closingFloat: null,
        salesCount: 0,
        totalCash: 0,
        totalCard: 0,
        totalMobileMoney: 0,
        totalCredit: 0,
        status: 'open',
      },
    ];

    this.stockMovements = [
      {
        id: 'mov-001',
        productId: this.products[0].id,
        variantId: this.variants[0].id,
        storeId: this.products[0].storeId,
        type: 'in',
        quantity: 12,
        reference: 'BR-2026-001',
        note: 'Réception stock initial vérifié',
        userId: 'usr-admin-modastyle',
        userName: 'Fanja Randria (Admin ModaStyle)',
        createdAt: '2026-02-20T09:15:00.000Z',
      },
    ];
  }

  private seedSubscriptions(): void {
    const now = new Date().toISOString();
    const trialEndsAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
    this.subscriptions = this.stores.map((s, idx) => {
      const catalog = getSubscriptionPlanCatalog(s.subscriptionPlan as SubscriptionPlan);
      return {
        id: `sub-${idx + 1}`,
        storeId: s.id,
        storeName: s.name,
        plan: (s.subscriptionPlan as SubscriptionPlan) ?? 'trial',
        monthlyFee: catalog?.monthlyFee ?? 0,
        annualFee: catalog?.annualFee ?? 0,
        status: 'trial',
        renewalDate: trialEndsAt.slice(0, 10),
        trialEndsAt,
        quotaUsers: catalog?.quotaUsers ?? 0,
        quotaProducts: catalog?.quotaProducts ?? null,
        quotaSales: catalog?.quotaSales ?? null,
        billingNote: undefined,
        createdAt: now,
        updatedAt: now,
      };
    });
  }

  private seedClientFrontOfficeData(): void {
    this.clientAccounts = [
      {
        id: 'cli-001',
        customerId: 'cust-001',
        name: 'Andry Rakotomalala',
        email: 'andry.rakoto@example.mg',
        phone: '+261 34 12 456 78',
        emailVerified: true,
        phoneVerified: true,
        passwordHash: hashPassword('Client2026!'),
        loyaltyPoints: 0,
        favoriteProductIds: ['prod-049', 'prod-101', 'prod-121'],
        favoriteStoreIds: ['store-technova', 'store-medialearn'],
        preferences: {
          emailPromos: true,
          smsOrders: true,
          digitalReleases: true,
          newsletter: true,
        },
        createdAt: '2026-02-01T09:00:00.000Z',
      },
      {
        id: 'cli-002',
        customerId: 'cust-003',
        name: 'Soa Razafindrabe',
        email: 'soa.razaf@example.mg',
        phone: '+261 33 71 904 22',
        emailVerified: true,
        phoneVerified: false,
        passwordHash: hashPassword('SoaClient2026!'),
        loyaltyPoints: 0,
        favoriteProductIds: ['prod-001', 'prod-025'],
        favoriteStoreIds: ['store-modastyle'],
        preferences: {
          emailPromos: true,
          smsOrders: false,
          digitalReleases: false,
          newsletter: true,
        },
        createdAt: '2026-02-14T14:20:00.000Z',
      },
    ];

    // Seed an initial paid order with digital + physical items for cli-001 (Andry) so Digital Library & Orders are rich immediately
    const ebookVar = this.variants.find((v) => v.storeId === 'store-digimedia')!;
    const ebookProd = this.products.find((p) => p.id === ebookVar.productId)!;
    const courseVar = this.variants.find((v) => v.storeId === 'store-medialearn')!;
    const courseProd = this.products.find((p) => p.id === courseVar.productId)!;
    const techVar = this.variants.find((v) => v.storeId === 'store-technova')!;
    const techProd = this.products.find((p) => p.id === techVar.productId)!;

    const seededOrderId = 'ord-seed-1000';
    const ebookPrice = getEffectiveVariantPrice(ebookVar);
    const coursePrice = getEffectiveVariantPrice(courseVar);
    const techPrice = getEffectiveVariantPrice(techVar);
    const total = ebookPrice + coursePrice + techPrice;

    this.orders.push({
      id: seededOrderId,
      orderNumber: 'CMD-1000',
      idempotencyKey: 'seed-cmd-1000',
      customerId: 'cust-001',
      customerName: 'Andry Rakotomalala',
      customerPhone: '+261 34 12 456 78',
      customerEmail: 'andry.rakoto@example.mg',
      deliveryMethod: 'delivery',
      deliveryVehicle: 'voiture',
      deliveryAddress: 'Lot II M 45 Avenue de l’Indépendance, Antananarivo 101',
      billingAddress: 'Immeuble Ny Havana Box 12, Antananarivo 101',
      items: [
        {
          id: 'oi-seed-1',
          productId: ebookProd.id,
          variantId: ebookVar.id,
          storeId: ebookProd.storeId,
          productName: ebookProd.name,
          variantName: ebookVar.name,
          sku: ebookVar.sku,
          quantity: 1,
          unitPrice: ebookPrice,
          originalUnitPrice: ebookVar.price,
          tvaRate: ebookProd.tvaRate,
          subtotal: ebookPrice,
        },
        {
          id: 'oi-seed-2',
          productId: courseProd.id,
          variantId: courseVar.id,
          storeId: courseProd.storeId,
          productName: courseProd.name,
          variantName: courseVar.name,
          sku: courseVar.sku,
          quantity: 1,
          unitPrice: coursePrice,
          originalUnitPrice: courseVar.price,
          tvaRate: courseProd.tvaRate,
          subtotal: coursePrice,
        },
        {
          id: 'oi-seed-3',
          productId: techProd.id,
          variantId: techVar.id,
          storeId: techProd.storeId,
          productName: techProd.name,
          variantName: techVar.name,
          sku: techVar.sku,
          quantity: 1,
          unitPrice: techPrice,
          originalUnitPrice: techVar.price,
          tvaRate: techProd.tvaRate,
          subtotal: techPrice,
        },
      ],
      storeAllocations: [
        { storeId: ebookProd.storeId, storeName: 'DigiMedia Store', subtotal: ebookPrice, status: 'confirmed', itemsCount: 1 },
        { storeId: courseProd.storeId, storeName: 'MediaLearn Digital', subtotal: coursePrice, status: 'confirmed', itemsCount: 1 },
        { storeId: techProd.storeId, storeName: 'TechNova Informatique', subtotal: techPrice, status: 'confirmed', itemsCount: 1 },
      ],
      subtotalAmount: total,
      discountAmount: 0,
      shippingFee: 0,
      totalAmount: total,
      estimatedDeliveryDate: '2026-04-12',
      paymentStatus: 'paid',
      status: 'confirmed',
      source: 'marketplace',
      createdAt: '2026-03-18T10:30:00.000Z',
    });

    this.payments.push({
      id: 'pay-seed-1000',
      orderId: seededOrderId,
      idempotencyKey: 'seed-pay-1000',
      method: 'mobile_money',
      amount: total,
      status: 'confirmed',
      reference: 'MVOLA-2026-88412',
      createdAt: '2026-03-18T10:31:00.000Z',
    });

    // Seed a shipped ('ready' = Expédié) physical order for cli-001 so real-time GPS delivery tracking is immediately active
    const shoesVar = this.variants.find((v) => v.storeId === 'store-urbanshoes') ?? techVar;
    const shoesProd = this.products.find((p) => p.id === shoesVar.productId) ?? techProd;
    const shoesPrice = getEffectiveVariantPrice(shoesVar);
    const shippedTotal = techPrice + shoesPrice;

    this.orders.unshift({
      id: 'ord-seed-1001',
      orderNumber: 'CMD-1001',
      idempotencyKey: 'seed-cmd-1001',
      customerId: 'cust-001',
      customerName: 'Andry Rakotomalala',
      customerPhone: '+261 34 12 456 78',
      customerEmail: 'andry.rakoto@example.mg',
      deliveryMethod: 'delivery',
      deliveryVehicle: 'moto',
      deliveryAddress: 'Lot II M 45 Avenue de l’Indépendance, Analakely, Antananarivo 101',
      billingAddress: 'Immeuble Ny Havana Box 12, Ankorondrano, Antananarivo 101',
      items: [
        {
          id: 'oi-seed-1001-1',
          productId: techProd.id,
          variantId: techVar.id,
          storeId: techProd.storeId,
          productName: techProd.name,
          variantName: techVar.name,
          sku: techVar.sku,
          quantity: 1,
          unitPrice: techPrice,
          originalUnitPrice: techVar.price,
          tvaRate: techProd.tvaRate,
          subtotal: techPrice,
        },
        {
          id: 'oi-seed-1001-2',
          productId: shoesProd.id,
          variantId: shoesVar.id,
          storeId: shoesProd.storeId,
          productName: shoesProd.name,
          variantName: shoesVar.name,
          sku: shoesVar.sku,
          quantity: 1,
          unitPrice: shoesPrice,
          originalUnitPrice: shoesVar.price,
          tvaRate: shoesProd.tvaRate,
          subtotal: shoesPrice,
        },
      ],
      storeAllocations: [
        { storeId: techProd.storeId, storeName: 'TechNova Informatique', subtotal: techPrice, status: 'ready', itemsCount: 1 },
        { storeId: shoesProd.storeId, storeName: 'Urban Shoes Analakely', subtotal: shoesPrice, status: 'ready', itemsCount: 1 },
      ],
      subtotalAmount: shippedTotal,
      discountAmount: 0,
      shippingFee: 0,
      totalAmount: shippedTotal,
      estimatedDeliveryDate: '2026-04-02',
      paymentStatus: 'paid',
      status: 'ready',
      source: 'marketplace',
      createdAt: '2026-03-22T08:15:00.000Z',
    });

    this.payments.unshift({
      id: 'pay-seed-1001',
      orderId: 'ord-seed-1001',
      idempotencyKey: 'seed-pay-1001',
      method: 'card',
      amount: shippedTotal,
      status: 'confirmed',
      reference: 'VISA-2026-44910',
      createdAt: '2026-03-22T08:16:00.000Z',
    });

    this.digitalProgress.set(`cli-001:${ebookProd.id}`, {
      completedModuleIds: ebookProd.digitalModules?.[0] ? [ebookProd.digitalModules[0].id] : [],
    });
    this.digitalProgress.set(`cli-001:${courseProd.id}`, {
      completedModuleIds: [],
      lastVideoModuleId: courseProd.digitalModules?.[0]?.id,
      lastPlaybackSeconds: 415,
    });

    this.reconcileLoyaltyPoints();

    this.reviews = [
      {
        id: 'rev-001',
        productId: techProd.id,
        customerId: 'cust-001',
        authorName: 'Andry Rakotomalala',
        rating: 5,
        title: 'Livraison rapide et matériel conforme',
        comment: 'Équipement testé sur place chez TechNova, facture TVA conforme et performances impeccables.',
        verifiedPurchase: true,
        createdAt: '2026-03-20T14:00:00.000Z',
      },
      {
        id: 'rev-002',
        productId: 'prod-001',
        customerId: 'cust-003',
        authorName: 'Soa Razafindrabe',
        rating: 5,
        title: 'Coupe soignée et tissu respirant',
        comment: 'Retrait prêt en 2h à Fianarantsoa, la taille correspond exactement au guide.',
        verifiedPurchase: true,
        createdAt: '2026-03-15T11:20:00.000Z',
      },
    ];

    this.questions = [
      {
        id: 'qa-001',
        productId: techProd.id,
        storeId: 'store-technova',
        authorName: 'Haja R.',
        question: 'La garantie 24 mois couvre-t-elle aussi la batterie et le chargeur d’origine ?',
        answer: 'Oui, la garantie constructeur TechNova couvre les défauts matériels pendant 24 mois (batterie 12 mois) dans notre atelier à Ankorondrano.',
        answeredBy: 'TechNova Informatique',
        createdAt: '2026-03-10T09:00:00.000Z',
      },
      {
        id: 'qa-002',
        productId: 'prod-025',
        storeId: 'store-urbanshoes',
        authorName: 'Niry M.',
        question: 'Puis-je essayer deux pointures différentes lors du retrait à Analakely ?',
        answer: 'Tout à fait, le Click & Collect Urban Shoes vous permet d’essayer en boutique avant de finaliser.',
        answeredBy: 'Urban Shoes Analakely',
        createdAt: '2026-03-11T16:10:00.000Z',
      },
    ];

    this.notifications = [
      {
        id: 'notif-003',
        clientId: 'cli-001',
        title: 'Commande CMD-1001 expédiée',
        message: 'Votre colis est en route vers Antananarivo. Consultez le suivi GPS en temps réel depuis votre espace commandes.',
        type: 'order',
        read: false,
        createdAt: '2026-03-22T09:15:00.000Z',
      },
      {
        id: 'notif-001',
        clientId: 'cli-001',
        title: 'Contenus numériques débloqués',
        message: `Vos achats ${ebookProd.name} et ${courseProd.name} sont prêts dans votre Bibliothèque numérique.`,
        type: 'digital',
        read: false,
        createdAt: '2026-03-18T10:32:00.000Z',
      },
      {
        id: 'notif-002',
        clientId: 'cli-001',
        title: 'Code promo actif : BIENVENUE10',
        message: 'Profitez de -10% supplémentaires dès 50 000 Ar sur tout le catalogue multi-boutiques.',
        type: 'promo',
        read: false,
        createdAt: '2026-03-21T08:00:00.000Z',
      },
    ];

    this.faqItems = [
      {
        id: 'faq-1',
        category: 'Commandes & Livraison',
        question: 'Comment fonctionne le panier multi-boutiques ?',
        answer: 'Vous pouvez commander des articles provenant de nos 6 boutiques dans un seul panier. Chaque enseigne prépare son colis ou met votre retrait Click & Collect à disposition selon sa ville (Antananarivo, Fianarantsoa, etc.).',
      },
      {
        id: 'faq-2',
        category: 'Commandes & Livraison',
        question: 'Quels sont les délais de livraison et options de retrait ?',
        answer: 'La livraison express à Antananarivo et Fianarantsoa est assurée sous 24 à 48h ouvrées. Le retrait Click & Collect en boutique est disponible dès 2h après validation de votre paiement.',
      },
      {
        id: 'faq-3',
        category: 'Paiements & Factures',
        question: 'Quels modes de paiement sont acceptés sur TechBoutique ?',
        answer: 'Nous acceptons Mobile Money (MVola, Orange Money, Airtel Money), Carte Bancaire Visa/Mastercard, le paiement à la livraison sur les zones éligibles ainsi que le règlement au guichet lors du retrait en boutique.',
      },
      {
        id: 'faq-4',
        category: 'Paiements & Factures',
        question: 'Comment télécharger ma facture PDF ?',
        answer: 'Rendez-vous dans votre Espace Client > Mes commandes & retours puis cliquez sur le bouton Facture PDF à côté de la commande concernée.',
      },
      {
        id: 'faq-5',
        category: 'Bibliothèque Numérique',
        question: 'Quand mes ebooks, licences et formations sont-ils disponibles ?',
        answer: 'Dès la confirmation du paiement, vos supports PDF, fichiers audio et modules vidéo apparaissent instantanément dans votre Bibliothèque numérique et sont consultables à tout moment.',
      },
      {
        id: 'faq-6',
        category: 'Retours & SAV',
        question: 'Quel est le délai de retour et comment ouvrir un dossier SAV ?',
        answer: "Vous disposez de 14 jours après réception pour initier un retour ou un échange depuis votre Espace Client > Mes commandes & retours, ou via le formulaire SAV de ce Centre d'aide.",
      },
      {
        id: 'faq-7',
        category: 'Retours & SAV',
        question: "Quelle garantie s'applique sur le matériel informatique et réseau ?",
        answer: 'Tous les ordinateurs, composants et équipements réseau vendus par TechNova et InfoConnect bénéficient d’une garantie vendeur de 12 mois minimum avec diagnostic SAV local.',
      },
      {
        id: 'faq-8',
        category: 'Compte & Devis B2B',
        question: 'Comment demander un devis entreprise (RFQ) ou des tarifs par volume ?',
        answer: 'Accédez au Portail Pro / B2B pour bénéficier des paliers de prix par quantité (MOQ), ou soumettez votre liste de références via le formulaire Demander un devis ci-dessous.',
      },
    ];
    try {
      const srcFaqPath = path.resolve(process.cwd(), 'src', 'data', 'faq.json');
      const publicFaqPath = path.resolve(process.cwd(), 'public', 'data', 'faq.json');
      const faqFilePath = fs.existsSync(srcFaqPath) ? srcFaqPath : publicFaqPath;
      if (fs.existsSync(faqFilePath)) {
        const parsed = JSON.parse(fs.readFileSync(faqFilePath, 'utf-8')) as FaqItem[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          this.faqItems = parsed;
        }
      }
    } catch {
      // Keep default seeded FAQ items if local JSON cannot be read
    }
  }

  private loadFaqCatalog(): void {
    try {
      const srcFaqPath = path.resolve(process.cwd(), 'src', 'data', 'faq.json');
      const publicFaqPath = path.resolve(process.cwd(), 'public', 'data', 'faq.json');
      const faqFilePath = fs.existsSync(srcFaqPath) ? srcFaqPath : publicFaqPath;
      if (fs.existsSync(faqFilePath)) {
        const parsed = JSON.parse(fs.readFileSync(faqFilePath, 'utf-8')) as FaqItem[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          this.faqItems = parsed;
        }
      }
    } catch {
      // Keep seeded FAQ items
    }
  }

  addAudit(entry: Omit<AuditLog, 'id' | 'createdAt'>): void {
    this.auditLogs.unshift({
      ...entry,
      id: `aud-${crypto.randomUUID().slice(0, 8)}`,
      createdAt: new Date().toISOString(),
    });
    if (this.auditLogs.length > 300) {
      this.auditLogs.length = 300;
    }
  }

  getPublicUserById(id: string): PublicStaffUser | null {
    const found = this.staffUsers.find((u) => u.id === id);
    return found ? sanitizeUser(found) : null;
  }

  listManagedStaffUsers(actor: PublicStaffUser): PublicStaffUser[] {
    return this.staffUsers
      .filter((user) => {
        if (actor.role === 'SUPERADMIN') return true;
        if (user.role === 'SUPERADMIN' || user.role === 'ADMIN') return false;
        return user.storeIds.some((storeId) => actor.storeIds.includes(storeId));
      })
      .map(sanitizeUser);
  }

  createManagedStaffUser(
    actor: PublicStaffUser,
    input: { name?: unknown; email?: unknown; password?: unknown; role?: unknown; storeIds?: unknown },
  ): { ok: true; user: PublicStaffUser } | { ok: false; error: string } {
    if (actor.role !== 'ADMIN') {
      return { ok: false, error: 'Seul un administrateur de boutique peut créer les comptes de ses employés.' };
    }
    const role = input.role as StaffRole;
    if (role !== 'MANAGER' && role !== 'CASHIER') {
      return { ok: false, error: 'Rôle utilisateur invalide.' };
    }

    const email = String(input.email ?? '').trim().toLowerCase().slice(0, 160);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || this.staffUsers.some((user) => user.email.toLowerCase() === email)) {
      return { ok: false, error: 'Email invalide ou déjà utilisé.' };
    }
    const password = String(input.password ?? '');
    const passwordCheck = validatePasswordStrength(password);
    if (!passwordCheck.ok) return passwordCheck;

    const requestedStoreIds = Array.isArray(input.storeIds)
      ? Array.from(new Set(input.storeIds.map(String).map((id) => id.trim()).filter(Boolean)))
      : [];
    const storeIds = requestedStoreIds.length > 0 ? requestedStoreIds : [...actor.storeIds];
    if (storeIds.length === 0 || !storeIds.every((storeId) => this.stores.some((store) => store.id === storeId))) {
      return { ok: false, error: 'Au moins une boutique valide doit être attribuée.' };
    }
    if (!storeIds.every((storeId) => actor.storeIds.includes(storeId))) {
      return { ok: false, error: 'Vous ne pouvez attribuer que vos propres boutiques.' };
    }

    const name = String(input.name ?? '').replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, 120) || email;
    const user: StaffUser = {
      id: `usr-${crypto.randomUUID().slice(0, 8)}`,
      name,
      email,
      role,
      storeIds,
      permissions: ROLE_PERMISSIONS[role],
      active: true,
      passwordHash: hashPassword(password),
    };
    this.staffUsers.push(user);
    this.addAudit({
      entityType: 'user',
      entityId: user.id,
      action: 'create',
      actorId: actor.id,
      actorName: actor.name,
      storeId: storeIds[0] ?? null,
      summary: `Création compte ${user.email} (${user.role})`,
    });
    this.save();
    return { ok: true, user: sanitizeUser(user) };
  }

  /**
   * Provision (or reset) the single SUPERADMIN account from trusted input.
   * Intended for CLI / deployment scripts only — never exposed via the public API.
   * On an empty database it creates the account. If a superadmin already exists,
   * it resets that account's password instead of creating a duplicate.
   */
  provisionSuperadmin(input: {
    email?: unknown;
    password?: unknown;
    name?: unknown;
  }):
    | { ok: true; user: PublicStaffUser; mode: 'created' | 'reset' }
    | { ok: false; error: string } {
    const email = String(input.email ?? '').trim().toLowerCase().slice(0, 160);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return { ok: false, error: 'Email invalide.' };
    }
    const password = String(input.password ?? '');
    const passwordCheck = validatePasswordStrength(password);
    if (!passwordCheck.ok) return passwordCheck;
    if (password.length < 12) {
      return { ok: false, error: 'Le mot de passe superadmin doit contenir au moins 12 caractères.' };
    }
    const name =
      String(input.name ?? '').replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, 120) ||
      'Superadmin TechBoutique';
    const allStoreIds = this.stores.map((store) => store.id);
    const now = new Date().toISOString();

    const existingSuper = this.staffUsers.find((user) => user.role === 'SUPERADMIN');
    if (existingSuper) {
      existingSuper.email = email;
      existingSuper.name = name;
      existingSuper.storeIds = allStoreIds;
      existingSuper.permissions = ROLE_PERMISSIONS.SUPERADMIN;
      existingSuper.active = true;
      existingSuper.passwordHash = hashPassword(password);
      this.addAudit({
        entityType: 'user',
        entityId: existingSuper.id,
        action: 'superadmin.reset',
        actorId: existingSuper.id,
        actorName: 'provisioning-cli',
        storeId: null,
        summary: `Réinitialisation du compte superadmin ${email}`,
      });
      this.save();
      return { ok: true, user: sanitizeUser(existingSuper), mode: 'reset' };
    }

    const user: StaffUser = {
      id: `usr-${crypto.randomUUID().slice(0, 8)}`,
      name,
      email,
      role: 'SUPERADMIN',
      storeIds: allStoreIds,
      permissions: ROLE_PERMISSIONS.SUPERADMIN,
      active: true,
      passwordHash: hashPassword(password),
    };
    this.staffUsers.push(user);
    this.addAudit({
      entityType: 'user',
      entityId: user.id,
      action: 'superadmin.create',
      actorId: user.id,
      actorName: 'provisioning-cli',
      storeId: null,
      summary: `Provisionnement du superadmin ${email}`,
    });
    this.save();
    return { ok: true, user: sanitizeUser(user), mode: 'created' };
  }

  createStaffSession(user: StaffUser, deviceLabel: string, ipAddress: string): StaffSessionRecord {
    const now = new Date().toISOString();
    const rec: StaffSessionRecord = {
      id: `ssess-${crypto.randomUUID().slice(0, 12)}`,
      userId: user.id,
      role: user.role,
      deviceLabel,
      ipAddress,
      createdAt: now,
      lastSeenAt: now,
      revokedAt: null,
    };
    this.staffSessions.unshift(rec);
    if (this.staffSessions.length > 200) {
      this.staffSessions.length = 200;
    }
    this.save();
    return clone(rec);
  }

  resolveStaffSession(userId: string, sessionId?: string): boolean {
    if (!sessionId) return false;
    const sess = this.staffSessions.find((s) => s.id === sessionId && s.userId === userId);
    if (!sess || sess.revokedAt) return false;
    sess.lastSeenAt = new Date().toISOString();
    return true;
  }

  async resolveStaffSessionDurably(userId: string, sessionId?: string): Promise<boolean> {
    if (!sessionId) return false;
    if (this.remotePersistence) {
      return this.remotePersistence.hasActiveStaffSession(userId, sessionId);
    }
    return this.resolveStaffSession(userId, sessionId);
  }

  revokeStaffSession(sessionId?: string): void {
    if (!sessionId) return;
    const sess = this.staffSessions.find((s) => s.id === sessionId);
    if (sess && !sess.revokedAt) {
      sess.revokedAt = new Date().toISOString();
      this.save();
    }
  }

  // M00 — Sessions (self)
  listStaffSessions(userId: string): StaffSessionRecord[] {
    return this.staffSessions
      .filter((s) => s.userId === userId && !s.revokedAt)
      .map((s) => clone(s));
  }

  revokeOwnSession(userId: string, sessionId: string): { ok: true } | { ok: false; error: string } {
    const sess = this.staffSessions.find((s) => s.id === sessionId && s.userId === userId);
    if (!sess) return { ok: false, error: 'Session introuvable.' };
    if (!sess.revokedAt) {
      sess.revokedAt = new Date().toISOString();
      this.save();
    }
    return { ok: true };
  }

  revokeAllStaffSessions(userId: string, exceptSessionId?: string): number {
    let count = 0;
    const now = new Date().toISOString();
    for (const s of this.staffSessions) {
      if (s.userId === userId && !s.revokedAt && s.id !== exceptSessionId) {
        s.revokedAt = now;
        count += 1;
      }
    }
    if (count > 0) this.save();
    return count;
  }

  // M00 — Préférences utilisateur (non financières)
  getPreferences(userId: string): Record<string, unknown> {
    return clone(this.userPreferences.get(userId) ?? {});
  }

  updatePreferences(userId: string, patch: Record<string, unknown>): Record<string, unknown> {
    const current = this.userPreferences.get(userId) ?? {};
    const next = { ...current, ...patch };
    this.userPreferences.set(userId, next);
    this.save();
    return clone(next);
  }

  resolveClientSession(clientId: string, sessionId?: string): PublicClientAccount | null {
    const account = this.clientAccounts.find((c) => c.id === clientId);
    if (!account) return null;
    if (sessionId) {
      const sess = this.clientSessions.find((s) => s.id === sessionId && s.clientId === clientId);
      if (!sess || sess.revokedAt) return null;
      sess.lastSeenAt = new Date().toISOString();
    }
    return sanitizeClientAccount(account);
  }

  changeClientPassword(
    clientId: string,
    currentPassword: string,
    newPassword: string,
    keepSessionId?: string,
  ): { ok: true } | { ok: false; error: string } {
    const account = this.clientAccounts.find((c) => c.id === clientId);
    if (!account) return { ok: false, error: 'Compte client introuvable.' };
    if (!verifyPassword(currentPassword, account.passwordHash)) {
      return { ok: false, error: 'Mot de passe actuel incorrect.' };
    }
    const strength = validatePasswordStrength(newPassword);
    if (!strength.ok) return strength;
    if (verifyPassword(newPassword, account.passwordHash)) {
      return { ok: false, error: 'Le nouveau mot de passe doit être différent de l’ancien.' };
    }
    account.passwordHash = hashPassword(newPassword);
    const now = new Date().toISOString();
    for (const sess of this.clientSessions) {
      if (sess.clientId === clientId && sess.id !== keepSessionId && !sess.revokedAt) {
        sess.revokedAt = now;
      }
    }
    this.save();
    return { ok: true };
  }

  registerClient(input: {
    name: string;
    email?: string;
    phone?: string;
    password: string;
    storeId?: string;
    deviceLabel: string;
    ipAddress: string;
  }): { ok: true; account: PublicClientAccount; session: ClientSessionRecord } | { ok: false; error: string } {
    const name = input.name.trim();
    const email = (input.email ?? '').trim().toLowerCase();
    const phone = (input.phone ?? '').trim();
    const phoneNorm = normalizePhone(phone);

    if (!name || (!email && !phoneNorm)) {
      return { ok: false, error: 'Nom complet et au moins un email ou numéro de téléphone requis.' };
    }
    const strength = validatePasswordStrength(input.password);
    if (!strength.ok) {
      return strength;
    }
    if (email && this.clientAccounts.some((c) => c.email.toLowerCase() === email)) {
      return { ok: false, error: 'Un compte existe déjà avec cet email.' };
    }
    if (phoneNorm && this.clientAccounts.some((c) => normalizePhone(c.phone) === phoneNorm)) {
      return { ok: false, error: 'Un compte existe déjà avec ce numéro de téléphone.' };
    }

    const customer: Customer = {
      id: `cust-${crypto.randomUUID().slice(0, 8)}`,
      type: 'individual',
      name,
      email,
      phone,
      addresses: [],
      storeIds: input.storeId ? [input.storeId] : [],
      status: 'active',
      notes: 'Compte créé via inscription Marketplace',
      creditBalance: 0,
      totalSpent: 0,
      orderCount: 0,
      createdAt: new Date().toISOString(),
    };
    this.customers.unshift(customer);

    const account: ClientAccount = {
      id: `cli-${crypto.randomUUID().slice(0, 8)}`,
      customerId: customer.id,
      name,
      email,
      phone,
      emailVerified: false,
      phoneVerified: false,
      passwordHash: hashPassword(input.password),
      loyaltyPoints: 0,
      favoriteProductIds: [],
      favoriteStoreIds: [],
      preferences: {
        emailPromos: true,
        smsOrders: true,
        digitalReleases: true,
        newsletter: false,
      },
      createdAt: new Date().toISOString(),
    };
    this.clientAccounts.push(account);

    const session: ClientSessionRecord = {
      id: `csess-${crypto.randomUUID().slice(0, 8)}`,
      clientId: account.id,
      deviceLabel: input.deviceLabel,
      ipAddress: input.ipAddress,
      createdAt: new Date().toISOString(),
      lastSeenAt: new Date().toISOString(),
      revokedAt: null,
    };
    this.clientSessions.unshift(session);

    this.notifications.unshift({
      id: `notif-${crypto.randomUUID().slice(0, 8)}`,
      clientId: account.id,
      title: 'Bienvenue sur TechBoutique',
      message: 'Votre espace client est prêt. Utilisez le code BIENVENUE10 (-10%) sur votre première commande.',
      type: 'promo',
      read: false,
      createdAt: new Date().toISOString(),
    });

    this.save();
    return { ok: true, account: sanitizeClientAccount(account), session: clone(session) };
  }

  loginClient(input: {
    identifier: string;
    password: string;
    deviceLabel: string;
    ipAddress: string;
  }): { ok: true; account: PublicClientAccount; session: ClientSessionRecord } | { ok: false; error: string } {
    const raw = input.identifier.trim();
    const emailLower = raw.toLowerCase();
    const phoneNorm = normalizePhone(raw);

    const account = this.clientAccounts.find(
      (c) =>
        (c.email && c.email.toLowerCase() === emailLower) ||
        (phoneNorm && normalizePhone(c.phone) === phoneNorm),
    );

    if (!account || !verifyPassword(input.password, account.passwordHash)) {
      return { ok: false, error: 'Identifiant ou mot de passe incorrect.' };
    }

    const session: ClientSessionRecord = {
      id: `csess-${crypto.randomUUID().slice(0, 8)}`,
      clientId: account.id,
      deviceLabel: input.deviceLabel,
      ipAddress: input.ipAddress,
      createdAt: new Date().toISOString(),
      lastSeenAt: new Date().toISOString(),
      revokedAt: null,
    };
    this.clientSessions.unshift(session);
    this.save();

    return { ok: true, account: sanitizeClientAccount(account), session: clone(session) };
  }

  getClientDigitalLibrary(client: PublicClientAccount): DigitalLibraryEntry[] {
    const clientOrders = this.orders.filter(
      (o) =>
        o.paymentStatus === 'paid' &&
        (o.customerId === client.customerId ||
          (client.email && o.customerEmail?.toLowerCase() === client.email.toLowerCase())),
    );

    const seen = new Map<string, DigitalLibraryEntry>();
    for (const order of clientOrders) {
      for (const item of order.items) {
        if (seen.has(item.productId)) continue;
        const product = this.products.find((p) => p.id === item.productId);
        if (!product || (product.type !== 'digital' && product.type !== 'service')) continue;
        const store = this.stores.find((s) => s.id === product.storeId);
        const modules: DigitalModule[] = product.digitalModules ?? [
          {
            id: `${product.id}-mod-1`,
            title: `${product.name} — Fichier principal`,
            format: product.type === 'digital' ? 'pdf' : 'formation',
            durationLabel: 'Accès complet',
            sizeLabel: '12 Mo',
            previewText: product.description,
            downloadFileName: `${slugify(product.name)}.txt`,
          },
        ];
        const prog = this.digitalProgress.get(`${client.id}:${product.id}`) ?? { completedModuleIds: [] };
        const progressPercent = modules.length
          ? Math.round((prog.completedModuleIds.length / modules.length) * 100)
          : 0;

        seen.set(product.id, {
          productId: product.id,
          productName: product.name,
          storeName: store?.name ?? 'Boutique Numérique',
          orderNumber: order.orderNumber,
          purchasedAt: order.createdAt,
          type: product.type,
          image: product.images[0] || store?.image || '',
          modules,
          progressPercent,
          completedModuleIds: prog.completedModuleIds,
          lastVideoModuleId: prog.lastVideoModuleId,
          lastPlaybackSeconds: prog.lastPlaybackSeconds,
        });
      }
    }

    return Array.from(seen.values());
  }

  getPublicSnapshot(): CatalogSnapshot {
    const now = new Date();
    const allPublicStores = this.listPublicStores();
    const activeStores = allPublicStores.map((s) => {
      const sub = this.subscriptions.find((x) => x.storeId === s.id);
      const effectiveEnd = sub?.status === 'trial' && sub.trialEndsAt ? sub.trialEndsAt : sub?.renewalDate;
      const expired = sub
        ? sub.status === 'past_due' || sub.status === 'suspended' || (effectiveEnd ? new Date(effectiveEnd) < now : false)
        : false;
      return { ...s, subscriptionExpired: expired } as Store;
    });
    const activeStoreIds = new Set(activeStores.map((s) => s.id));
    const activeCategories = this.categories.filter((c) => c.status === 'active');
    const activeCatIds = new Set(activeCategories.map((c) => c.id));
    const publishedProducts = this.products.filter(
      (p) =>
        p.status === 'active' &&
        p.published &&
        p.marketplaceVisible &&
        p.channels.includes('marketplace') &&
        activeStoreIds.has(p.storeId) &&
        activeCatIds.has(p.categoryId),
    );
    const pubProdIds = new Set(publishedProducts.map((p) => p.id));
    const activeVariants = this.variants.filter((v) => v.status === 'active' && pubProdIds.has(v.productId));
    const activeVarIds = new Set(activeVariants.map((v) => v.id));
    const publicStock = this.stock.filter((st) => activeVarIds.has(st.variantId));

    const pubOfferIds = new Set(publishedProducts.map((p) => p.id));
    const publicOffers = this.offers.filter((o) => pubOfferIds.has(o.productId) && activeStoreIds.has(o.storeId));
    const publicProducts = clone(publishedProducts).map((product) => {
      const validImages = product.images?.filter((image) => image.trim()) ?? [];
      if (validImages.length) {
        return validImages.length === product.images?.length
          ? product
          : { ...product, images: validImages };
      }
      return {
        ...product,
        images: [getCatalogProductCover(product.storeId, product.name, product.id)],
      };
    });

    return {
      version: this.catalogVersion,
      generatedAt: new Date().toISOString(),
      stores: clone(activeStores),
      categories: clone(activeCategories),
      products: publicProducts,
      variants: clone(activeVariants),
      stock: clone(publicStock),
      offers: clone(publicOffers),
      settings: { ...this.settings },
    };
  }

  createCategory(actor: PublicStaffUser, input: Partial<Category>): { ok: true; category: Category } | { ok: false; error: string } {
    const name = (input.name ?? '').trim();
    const slug = slugify(input.slug || name);
    if (!name || !slug) {
      return { ok: false, error: 'Nom et slug de catégorie obligatoires.' };
    }
    let code = (input.code ?? '').trim().toUpperCase();
    if (!code) {
      let next = this.categories.length + 1;
      do {
        code = `CAT-${String(next).padStart(3, '0')}`;
        next += 1;
      } while (this.categories.some((category) => category.code.toUpperCase() === code));
    }
    if (this.categories.some((c) => c.slug === slug)) {
      return { ok: false, error: `Le slug "${slug}" existe déjà.` };
    }
    if (this.categories.some((c) => c.code.toUpperCase() === code)) {
      return { ok: false, error: `Le code "${code}" existe déjà.` };
    }
    const parent = input.parentId ? this.categories.find((c) => c.id === input.parentId) : null;
    if (input.parentId && !parent) {
      return { ok: false, error: 'Catégorie parente introuvable.' };
    }
    // Max depth validation (SECURITY-TEST-CATEGORY §20)
    const newLevel = parent ? parent.level + 1 : 0;
    if (newLevel > 5) {
      return { ok: false, error: 'Profondeur maximale (5 niveaux) dépassée.' };
    }

    const cat: Category = {
      id: `cat-${crypto.randomUUID().slice(0, 8)}`,
      code,
      slug,
      name,
      parentId: parent ? parent.id : null,
      level: newLevel,
      status: input.status ?? 'active',
      order: input.order ?? this.categories.length + 1,
      description: input.description ?? '',
      seoTitle: input.seoTitle ?? `${name} — TechBoutique`,
      seoDescription: input.seoDescription ?? '',
      metaTitle: input.metaTitle ?? `${name} | TechBoutique`,
      metaDescription: input.metaDescription ?? '',
      bannerUrl: input.bannerUrl ?? parent?.bannerUrl ?? '',
      showInMenu: input.showInMenu ?? true,
      showOnHome: input.showOnHome ?? false,
      channels: input.channels?.length ? input.channels : ['pos', 'web', 'mobile', 'marketplace'],
      attributes: input.attributes ?? [],
      supportsSize: input.supportsSize ?? parent?.supportsSize ?? false,
      version: 1,
    };

    this.categories.push(cat);
    this.bumpVersion();
    this.addAudit({
      entityType: 'category',
      entityId: cat.id,
      action: 'create',
      actorId: actor.id,
      actorName: actor.name,
      storeId: null,
      summary: `Création de la catégorie ${cat.name} (${cat.code})`,
    });
    this.save();
    return { ok: true, category: clone(cat) };
  }

  updateCategory(
    actor: PublicStaffUser,
    id: string,
    patch: Partial<Category>,
  ): { ok: true; category: Category } | { ok: false; error: string } {
    const idx = this.categories.findIndex((c) => c.id === id);
    if (idx === -1) return { ok: false, error: 'Catégorie introuvable.' };

    const current = this.categories[idx];
    const nextParentId = patch.parentId !== undefined ? patch.parentId : current.parentId;
    if (wouldCreateCategoryCycle(id, nextParentId, this.categories)) {
      return { ok: false, error: 'Boucle hiérarchique détectée : une catégorie ne peut pas être enfant d’elle-même.' };
    }

    const nextSlug = patch.slug ? slugify(patch.slug) : current.slug;
    const nextCode = patch.code ? patch.code.trim().toUpperCase() : current.code;

    if (this.categories.some((c) => c.id !== id && c.slug === nextSlug)) {
      return { ok: false, error: `Le slug "${nextSlug}" est déjà utilisé.` };
    }
    if (this.categories.some((c) => c.id !== id && c.code.toUpperCase() === nextCode)) {
      return { ok: false, error: `Le code "${nextCode}" est déjà utilisé.` };
    }

    const parent = nextParentId ? this.categories.find((c) => c.id === nextParentId) : null;
    const newLevel = parent ? parent.level + 1 : 0;
    // Max depth validation
    if (newLevel > 5) {
      return { ok: false, error: 'Profondeur maximale (5 niveaux) dépassée.' };
    }
    const updated: Category = {
      ...current,
      ...patch,
      id: current.id,
      slug: nextSlug,
      code: nextCode,
      parentId: nextParentId,
      level: newLevel,
      version: (current.version ?? 1) + 1,
    };
    this.categories[idx] = updated;
    this.bumpVersion();
    this.addAudit({
      entityType: 'category',
      entityId: id,
      action: 'update',
      actorId: actor.id,
      actorName: actor.name,
      storeId: null,
      summary: `Mise à jour de la catégorie ${updated.name} (statut: ${updated.status})`,
    });
    this.save();
    return { ok: true, category: clone(updated) };
  }

  deleteCategory(actor: PublicStaffUser, id: string): { ok: true } | { ok: false; error: string } {
    const idx = this.categories.findIndex((c) => c.id === id);
    if (idx === -1) return { ok: false, error: 'Catégorie introuvable.' };

    const check = validateCategoryDeletion(id, this.categories, this.products);
    if (!check.allowed) {
      return { ok: false, error: check.reason ?? 'Suppression refusée.' };
    }

    const removed = this.categories.splice(idx, 1)[0];
    this.bumpVersion();
    this.addAudit({
      entityType: 'category',
      entityId: id,
      action: 'delete',
      actorId: actor.id,
      actorName: actor.name,
      storeId: null,
      summary: `Suppression de la catégorie ${removed.name}`,
    });
    this.save();
    return { ok: true };
  }

  setCategoryStatus(
    actor: PublicStaffUser,
    id: string,
    status: Category['status'],
  ): { ok: true; category: Category } | { ok: false; error: string } {
    const idx = this.categories.findIndex((c) => c.id === id);
    if (idx === -1) return { ok: false, error: 'Catégorie introuvable.' };
    const current = this.categories[idx];
    current.status = status;
    current.version = (current.version ?? 1) + 1;
    this.bumpVersion();
    this.addAudit({
      entityType: 'category',
      entityId: id,
      action: status === 'archived' ? 'archive' : 'restore',
      actorId: actor.id,
      actorName: actor.name,
      storeId: null,
      summary: `Catégorie ${current.name} → ${status}`,
    });
    this.save();
    return { ok: true, category: clone(current) };
  }

  // ============================================================================
  // Brand module (CDC-BRAND)
  // ============================================================================

  listBrands(actor: PublicStaffUser): Brand[] {
    return this.brands.map((b) => clone(b));
  }

  createBrand(
    actor: PublicStaffUser,
    input: Partial<Brand>,
  ): { ok: true; brand: Brand } | { ok: false; error: string } {
    const name = (input.name ?? '').trim();
    const code = (input.code ?? '').trim().toUpperCase();
    if (!name || !code) {
      return { ok: false, error: 'Nom et code obligatoires.' };
    }
    if (this.brands.some((b) => b.code === code)) {
      return { ok: false, error: `Le code "${code}" existe déjà.` };
    }
    const slug = slugify(input.slug || name);
    if (this.brands.some((b) => b.slug === slug)) {
      return { ok: false, error: `Le slug "${slug}" existe déjà.` };
    }
    const now = new Date().toISOString();
    const brand: Brand = {
      id: `brand-${crypto.randomUUID().slice(0, 8)}`,
      code,
      slug,
      name,
      description: input.description,
      shortDescription: input.shortDescription,
      logoUrl: input.logoUrl,
      bannerUrl: input.bannerUrl,
      colorPrimary: input.colorPrimary,
      colorSecondary: input.colorSecondary,
      country: input.country,
      website: input.website,
      email: input.email,
      phone: input.phone,
      address: input.address,
      foundedYear: input.foundedYear,
      status: input.status ?? 'ACTIVE',
      featured: input.featured ?? false,
      visiblePublic: input.visiblePublic ?? true,
      showInNav: input.showInNav ?? true,
      showInFilters: input.showInFilters ?? true,
      showOnProductPage: input.showOnProductPage ?? true,
      publicPageEnabled: input.publicPageEnabled ?? true,
      sortOrder: input.sortOrder ?? this.brands.length + 1,
      metaTitle: input.metaTitle,
      metaDescription: input.metaDescription,
      createdAt: now,
      updatedAt: now,
      version: 1,
    };
    this.brands.push(brand);
    this.bumpVersion();
    this.addAudit({
      entityType: 'brand',
      entityId: brand.id,
      action: 'create',
      actorId: actor.id,
      actorName: actor.name,
      storeId: null,
      summary: `Création marque ${brand.name} (${brand.code})`,
    });
    this.save();
    return { ok: true, brand: clone(brand) };
  }

  updateBrand(
    actor: PublicStaffUser,
    id: string,
    patch: Partial<Brand>,
  ): { ok: true; brand: Brand } | { ok: false; error: string } {
    const idx = this.brands.findIndex((b) => b.id === id);
    if (idx === -1) return { ok: false, error: 'Marque introuvable.' };
    const current = this.brands[idx];
    if (patch.name !== undefined) current.name = String(patch.name).trim().slice(0, 150);
    if (patch.code !== undefined) {
      const newCode = String(patch.code).trim().toUpperCase();
      if (this.brands.some((b) => b.id !== id && b.code === newCode)) {
        return { ok: false, error: 'Ce code est déjà utilisé.' };
      }
      current.code = newCode;
    }
    if (patch.slug !== undefined) {
      const newSlug = slugify(String(patch.slug));
      if (this.brands.some((b) => b.id !== id && b.slug === newSlug)) {
        return { ok: false, error: 'Ce slug est déjà utilisé.' };
      }
      current.slug = newSlug;
    }
    if (patch.description !== undefined) current.description = patch.description;
    if (patch.shortDescription !== undefined) current.shortDescription = patch.shortDescription;
    if (patch.logoUrl !== undefined) current.logoUrl = patch.logoUrl;
    if (patch.bannerUrl !== undefined) current.bannerUrl = patch.bannerUrl;
    if (patch.country !== undefined) current.country = patch.country;
    if (patch.website !== undefined) current.website = patch.website;
    if (patch.status !== undefined) current.status = patch.status;
    if (patch.featured !== undefined) current.featured = Boolean(patch.featured);
    if (patch.visiblePublic !== undefined) current.visiblePublic = Boolean(patch.visiblePublic);
    if (patch.sortOrder !== undefined) current.sortOrder = Math.max(0, Number(patch.sortOrder));
    current.version = (current.version ?? 1) + 1;
    current.updatedAt = new Date().toISOString();
    this.bumpVersion();
    this.addAudit({
      entityType: 'brand',
      entityId: id,
      action: 'update',
      actorId: actor.id,
      actorName: actor.name,
      storeId: null,
      summary: `Mise à jour marque ${current.name}`,
    });
    this.save();
    return { ok: true, brand: clone(current) };
  }

  setBrandStatus(
    actor: PublicStaffUser,
    id: string,
    status: Brand['status'],
  ): { ok: true; brand: Brand } | { ok: false; error: string } {
    const idx = this.brands.findIndex((b) => b.id === id);
    if (idx === -1) return { ok: false, error: 'Marque introuvable.' };
    const current = this.brands[idx];
    current.status = status;
    current.version = (current.version ?? 1) + 1;
    current.updatedAt = new Date().toISOString();
    this.bumpVersion();
    this.addAudit({
      entityType: 'brand',
      entityId: id,
      action: status === 'ARCHIVED' ? 'archive' : 'status_change',
      actorId: actor.id,
      actorName: actor.name,
      storeId: null,
      summary: `Marque ${current.name} → ${status}`,
    });
    this.save();
    return { ok: true, brand: clone(current) };
  }

  deleteBrand(actor: PublicStaffUser, id: string): { ok: true } | { ok: false; error: string } {
    const idx = this.brands.findIndex((b) => b.id === id);
    if (idx === -1) return { ok: false, error: 'Marque introuvable.' };
    const brand = this.brands[idx];
    // Check if used by products
    const usedByProducts = this.products.some((p) => p.brand === brand.name);
    if (usedByProducts) {
      return { ok: false, error: 'Cette marque est utilisée par des produits. Désactivez-la ou archivez-la.' };
    }
    this.brands.splice(idx, 1);
    this.bumpVersion();
    this.addAudit({
      entityType: 'brand',
      entityId: id,
      action: 'delete',
      actorId: actor.id,
      actorName: actor.name,
      storeId: null,
      summary: `Suppression marque ${brand.name}`,
    });
    this.save();
    return { ok: true };
  }

  seedBrands(): void {
    if (this.brands.length > 0) return;
    const now = new Date().toISOString();
    const seedData: Array<{ name: string; code: string; country?: string }> = [
      { name: 'Lenovo', code: 'LENOVO', country: 'Chine' },
      { name: 'HP', code: 'HP', country: 'États-Unis' },
      { name: 'Dell', code: 'DELL', country: 'États-Unis' },
      { name: 'ASUS', code: 'ASUS', country: 'Taïwan' },
      { name: 'TP-Link', code: 'TPLINK', country: 'Chine' },
      { name: 'MikroTik', code: 'MIKROTIK', country: 'Lettonie' },
      { name: 'Samsung', code: 'SAMSUNG', country: 'Corée du Sud' },
      { name: 'Apple', code: 'APPLE', country: 'États-Unis' },
      { name: 'Techzone', code: 'TECHZONE', country: 'Madagascar' },
    ];
    this.brands = seedData.map((b, i) => ({
      id: `brand-${i + 1}`,
      code: b.code,
      slug: slugify(b.name),
      name: b.name,
      country: b.country,
      status: 'ACTIVE',
      featured: i < 3,
      visiblePublic: true,
      showInNav: true,
      showInFilters: true,
      showOnProductPage: true,
      publicPageEnabled: true,
      sortOrder: i + 1,
      createdAt: now,
      updatedAt: now,
      version: 1,
    }));
  }

  // ============================================================================
  // Range/Collection module (CDC-RANGE)
  // ============================================================================

  listRanges(actor: PublicStaffUser): BrandRange[] {
    return this.ranges.map((r) => clone(r));
  }

  createRange(
    actor: PublicStaffUser,
    input: Partial<BrandRange>,
  ): { ok: true; range: BrandRange } | { ok: false; error: string } {
    const name = (input.name ?? '').trim();
    const code = (input.code ?? '').trim().toUpperCase();
    const brandId = input.brandId;
    if (!name || !code || !brandId) {
      return { ok: false, error: 'Nom, code et marque obligatoires.' };
    }
    const brand = this.brands.find((b) => b.id === brandId);
    if (!brand) return { ok: false, error: 'Marque introuvable.' };
    if (this.ranges.some((r) => r.brandId === brandId && r.code === code)) {
      return { ok: false, error: `Le code "${code}" existe déjà pour cette marque.` };
    }
    const slug = slugify(input.slug || name);
    if (this.ranges.some((r) => r.brandId === brandId && r.slug === slug)) {
      return { ok: false, error: `Le slug "${slug}" existe déjà pour cette marque.` };
    }
    const now = new Date().toISOString();
    const range: BrandRange = {
      id: `range-${crypto.randomUUID().slice(0, 8)}`,
      brandId,
      code,
      slug,
      name,
      type: input.type ?? 'RANGE',
      description: input.description,
      shortDescription: input.shortDescription,
      logoUrl: input.logoUrl,
      bannerUrl: input.bannerUrl,
      colorPrimary: input.colorPrimary,
      colorSecondary: input.colorSecondary,
      status: input.status ?? 'ACTIVE',
      featured: input.featured ?? false,
      visiblePublic: input.visiblePublic ?? true,
      showInFilters: input.showInFilters ?? true,
      showInNav: input.showInNav ?? false,
      publicPageEnabled: input.publicPageEnabled ?? true,
      sortOrder: input.sortOrder ?? this.ranges.length + 1,
      metaTitle: input.metaTitle,
      metaDescription: input.metaDescription,
      startDate: input.startDate,
      endDate: input.endDate,
      createdAt: now,
      updatedAt: now,
      version: 1,
    };
    this.ranges.push(range);
    this.bumpVersion();
    this.addAudit({
      entityType: 'range',
      entityId: range.id,
      action: 'create',
      actorId: actor.id,
      actorName: actor.name,
      storeId: null,
      summary: `Création gamme ${range.name} (${range.code})`,
    });
    this.save();
    return { ok: true, range: clone(range) };
  }

  updateRange(
    actor: PublicStaffUser,
    id: string,
    patch: Partial<BrandRange>,
  ): { ok: true; range: BrandRange } | { ok: false; error: string } {
    const idx = this.ranges.findIndex((r) => r.id === id);
    if (idx === -1) return { ok: false, error: 'Gamme introuvable.' };
    const current = this.ranges[idx];
    if (patch.name !== undefined) current.name = String(patch.name).trim().slice(0, 150);
    if (patch.code !== undefined) {
      const newCode = String(patch.code).trim().toUpperCase();
      if (this.ranges.some((r) => r.id !== id && r.brandId === current.brandId && r.code === newCode)) {
        return { ok: false, error: 'Ce code est déjà utilisé pour cette marque.' };
      }
      current.code = newCode;
    }
    if (patch.slug !== undefined) {
      const newSlug = slugify(String(patch.slug));
      if (this.ranges.some((r) => r.id !== id && r.brandId === current.brandId && r.slug === newSlug)) {
        return { ok: false, error: 'Ce slug est déjà utilisé pour cette marque.' };
      }
      current.slug = newSlug;
    }
    if (patch.description !== undefined) current.description = patch.description;
    if (patch.type !== undefined) current.type = patch.type;
    if (patch.status !== undefined) current.status = patch.status;
    if (patch.featured !== undefined) current.featured = Boolean(patch.featured);
    if (patch.visiblePublic !== undefined) current.visiblePublic = Boolean(patch.visiblePublic);
    if (patch.sortOrder !== undefined) current.sortOrder = Math.max(0, Number(patch.sortOrder));
    current.version = (current.version ?? 1) + 1;
    current.updatedAt = new Date().toISOString();
    this.bumpVersion();
    this.addAudit({
      entityType: 'range',
      entityId: id,
      action: 'update',
      actorId: actor.id,
      actorName: actor.name,
      storeId: null,
      summary: `Mise à jour gamme ${current.name}`,
    });
    this.save();
    return { ok: true, range: clone(current) };
  }

  setRangeStatus(
    actor: PublicStaffUser,
    id: string,
    status: BrandRange['status'],
  ): { ok: true; range: BrandRange } | { ok: false; error: string } {
    const idx = this.ranges.findIndex((r) => r.id === id);
    if (idx === -1) return { ok: false, error: 'Gamme introuvable.' };
    const current = this.ranges[idx];
    current.status = status;
    current.version = (current.version ?? 1) + 1;
    current.updatedAt = new Date().toISOString();
    this.bumpVersion();
    this.addAudit({
      entityType: 'range',
      entityId: id,
      action: status === 'ARCHIVED' ? 'archive' : 'status_change',
      actorId: actor.id,
      actorName: actor.name,
      storeId: null,
      summary: `Gamme ${current.name} → ${status}`,
    });
    this.save();
    return { ok: true, range: clone(current) };
  }

  deleteRange(actor: PublicStaffUser, id: string): { ok: true } | { ok: false; error: string } {
    const idx = this.ranges.findIndex((r) => r.id === id);
    if (idx === -1) return { ok: false, error: 'Gamme introuvable.' };
    const range = this.ranges[idx];
    // Check if used by products (by rangeId or name match)
    const used = this.products.some((p) => (p as any).rangeId === id || (p as any).rangeName === range.name);
    if (used) {
      return { ok: false, error: 'Cette gamme est utilisée par des produits. Désactivez-la ou archivez-la.' };
    }
    this.ranges.splice(idx, 1);
    this.bumpVersion();
    this.addAudit({
      entityType: 'range',
      entityId: id,
      action: 'delete',
      actorId: actor.id,
      actorName: actor.name,
      storeId: null,
      summary: `Suppression gamme ${range.name}`,
    });
    this.save();
    return { ok: true };
  }

  seedRanges(): void {
    if (this.ranges.length > 0) return;
    const now = new Date().toISOString();
    const seedData: Array<{ brandCode: string; name: string; code: string; type: 'RANGE' | 'COLLECTION' }> = [
      { brandCode: 'LENOVO', name: 'ThinkPad', code: 'THINKPAD', type: 'RANGE' },
      { brandCode: 'LENOVO', name: 'IdeaPad', code: 'IDEAPAD', type: 'RANGE' },
      { brandCode: 'LENOVO', name: 'Legion', code: 'LEGION', type: 'RANGE' },
      { brandCode: 'TPLINK', name: 'Archer', code: 'ARCHER', type: 'RANGE' },
      { brandCode: 'TPLINK', name: 'Deco', code: 'DECO', type: 'RANGE' },
      { brandCode: 'SAMSUNG', name: 'Galaxy S', code: 'GALAXYS', type: 'SERIES' as any },
    ];
    this.ranges = seedData.map((r, i) => {
      const brand = this.brands.find((b) => b.code === r.brandCode);
      return {
        id: `range-${i + 1}`,
        brandId: brand?.id ?? '',
        code: r.code,
        slug: slugify(r.name),
        name: r.name,
        type: r.type,
        status: 'ACTIVE',
        featured: i < 2,
        visiblePublic: true,
        showInFilters: true,
        showInNav: false,
        publicPageEnabled: true,
        sortOrder: i + 1,
        createdAt: now,
        updatedAt: now,
        version: 1,
      };
    });
  }

  // ============================================================================
  // Catalog Settings module (CDC-CATALOG-SETTINGS)
  // ============================================================================

  getCatalogSettings(actor: PublicStaffUser): CatalogSetting[] {
    return this.catalogSettings.map((s) => clone(s));
  }

  getCatalogSetting(key: string): CatalogSetting | undefined {
    return this.catalogSettings.find((s) => s.key === key);
  }

  setCatalogSetting(
    actor: PublicStaffUser,
    key: string,
    value: unknown,
  ): { ok: true; setting: CatalogSetting } | { ok: false; error: string } {
    const existing = this.catalogSettings.find((s) => s.key === key);
    if (existing) {
      if (existing.locked) {
        return { ok: false, error: 'Ce paramètre est verrouillé par le système.' };
      }
      if (!existing.overridable) {
        return { ok: false, error: 'Ce paramètre ne peut pas être surchargé.' };
      }
      existing.value = value;
      existing.source = 'TENANT';
      existing.version = (existing.version ?? 1) + 1;
      existing.updatedAt = new Date().toISOString();
      this.bumpVersion();
      this.addAudit({
        entityType: 'category',
        entityId: key,
        action: 'setting.update',
        actorId: actor.id,
        actorName: actor.name,
        storeId: null,
        summary: `Paramètre ${key} mis à jour`,
      });
      this.save();
      return { ok: true, setting: clone(existing) };
    }
    // Create new setting
    const now = new Date().toISOString();
    const setting: CatalogSetting = {
      key,
      section: key.split('.')[0] ?? 'general',
      value,
      valueType: typeof value === 'number' ? 'NUMBER' : typeof value === 'boolean' ? 'BOOLEAN' : 'STRING',
      defaultValue: value,
      source: 'TENANT',
      sensitive: false,
      public: false,
      locked: false,
      overridable: true,
      version: 1,
      updatedAt: now,
    };
    this.catalogSettings.push(setting);
    this.bumpVersion();
    this.addAudit({
      entityType: 'category',
      entityId: key,
      action: 'setting.create',
      actorId: actor.id,
      actorName: actor.name,
      storeId: null,
      summary: `Paramètre ${key} créé`,
    });
    this.save();
    return { ok: true, setting: clone(setting) };
  }

  resetCatalogSetting(
    actor: PublicStaffUser,
    key: string,
  ): { ok: true; setting: CatalogSetting } | { ok: false; error: string } {
    const existing = this.catalogSettings.find((s) => s.key === key);
    if (!existing) {
      return { ok: false, error: 'Paramètre introuvable.' };
    }
    if (existing.locked) {
      return { ok: false, error: 'Ce paramètre est verrouillé.' };
    }
    existing.value = existing.defaultValue;
    existing.source = 'SYSTEM';
    existing.version = (existing.version ?? 1) + 1;
    existing.updatedAt = new Date().toISOString();
    this.bumpVersion();
    this.addAudit({
      entityType: 'category',
      entityId: key,
      action: 'setting.reset',
      actorId: actor.id,
      actorName: actor.name,
      storeId: null,
      summary: `Paramètre ${key} réinitialisé`,
    });
    this.save();
    return { ok: true, setting: clone(existing) };
  }

  seedCatalogSettings(): void {
    if (this.catalogSettings.length > 0) return;
    const now = new Date().toISOString();
    this.catalogSettings = [
      { key: 'general.catalogName', section: 'general', value: 'Catalogue Techzone', valueType: 'STRING', defaultValue: 'Catalogue Techzone', source: 'SYSTEM', sensitive: false, public: true, locked: false, overridable: true, version: 1, updatedAt: now },
      { key: 'general.currency', section: 'general', value: 'MGA', valueType: 'STRING', defaultValue: 'MGA', source: 'SYSTEM', sensitive: false, public: true, locked: false, overridable: true, version: 1, updatedAt: now },
      { key: 'general.productsPerPage', section: 'general', value: 24, valueType: 'NUMBER', defaultValue: 24, source: 'SYSTEM', sensitive: false, public: true, locked: false, overridable: true, version: 1, updatedAt: now },
      { key: 'product.requireBrand', section: 'products', value: false, valueType: 'BOOLEAN', defaultValue: false, source: 'SYSTEM', sensitive: false, public: false, locked: false, overridable: true, version: 1, updatedAt: now },
      { key: 'product.requireCategory', section: 'products', value: true, valueType: 'BOOLEAN', defaultValue: true, source: 'SYSTEM', sensitive: false, public: false, locked: false, overridable: true, version: 1, updatedAt: now },
      { key: 'product.requirePrice', section: 'products', value: true, valueType: 'BOOLEAN', defaultValue: true, source: 'SYSTEM', sensitive: false, public: false, locked: false, overridable: true, version: 1, updatedAt: now },
      { key: 'variant.maxAxes', section: 'products', value: 3, valueType: 'NUMBER', defaultValue: 3, source: 'SYSTEM', sensitive: false, public: false, locked: false, overridable: true, version: 1, updatedAt: now },
      { key: 'stock.allowNegative', section: 'stock', value: false, valueType: 'BOOLEAN', defaultValue: false, source: 'SYSTEM', sensitive: true, public: false, locked: false, overridable: true, version: 1, updatedAt: now },
      { key: 'seo.metaTitleTemplate', section: 'seo', value: '{product_name} | {brand_name} | Techzone', valueType: 'STRING', defaultValue: '{product_name} | {brand_name} | Techzone', source: 'SYSTEM', sensitive: false, public: false, locked: false, overridable: true, version: 1, updatedAt: now },
      { key: 'workflow.validationRequired', section: 'workflow', value: true, valueType: 'BOOLEAN', defaultValue: true, source: 'SYSTEM', sensitive: true, public: false, locked: false, overridable: true, version: 1, updatedAt: now },
      { key: 'workflow.directPublishAllowed', section: 'workflow', value: false, valueType: 'BOOLEAN', defaultValue: false, source: 'SYSTEM', sensitive: true, public: false, locked: false, overridable: true, version: 1, updatedAt: now },
    ];
  }

  // ============================================================================
  // Import/Export module (TECH-CATALOG-IMPORT-EXPORT)
  // ============================================================================

  createImportJob(actor: PublicStaffUser, input: { entityType: string; fileName?: string; dryRun?: boolean }): CatalogImportJob {
    const now = new Date().toISOString();
    const job: CatalogImportJob = {
      id: `imp-${crypto.randomUUID().slice(0, 8)}`,
      tenantId: actor.storeIds[0] ?? '',
      entityType: input.entityType,
      status: 'UPLOADED',
      fileName: input.fileName,
      totalRows: 0,
      validRows: 0,
      errorRows: 0,
      createdRows: 0,
      updatedRows: 0,
      skippedRows: 0,
      progress: 0,
      dryRun: input.dryRun ?? false,
      createdAt: now,
      updatedAt: now,
    };
    this.catalogImportJobs.unshift(job);
    this.save();
    return job;
  }

  getImportJob(id: string): CatalogImportJob | undefined {
    return this.catalogImportJobs.find((j) => j.id === id);
  }

  listImportJobs(): CatalogImportJob[] {
    return this.catalogImportJobs.map((j) => ({ ...j }));
  }

  updateImportJob(id: string, patch: Partial<CatalogImportJob>): { ok: true; job: CatalogImportJob } | { ok: false; error: string } {
    const job = this.catalogImportJobs.find((j) => j.id === id);
    if (!job) return { ok: false, error: 'Job introuvable.' };
    Object.assign(job, patch);
    job.updatedAt = new Date().toISOString();
    this.save();
    return { ok: true, job };
  }

  createExportJob(actor: PublicStaffUser, input: { entityType: string; format: string }): CatalogExportJob {
    const now = new Date().toISOString();
    const job: CatalogExportJob = {
      id: `exp-${crypto.randomUUID().slice(0, 8)}`,
      tenantId: actor.storeIds[0] ?? '',
      entityType: input.entityType,
      status: 'PENDING',
      format: input.format,
      rowCount: 0,
      createdAt: now,
      updatedAt: now,
    };
    this.catalogExportJobs.unshift(job);
    this.save();
    return job;
  }

  getExportJob(id: string): CatalogExportJob | undefined {
    return this.catalogExportJobs.find((j) => j.id === id);
  }

  listExportJobs(): CatalogExportJob[] {
    return this.catalogExportJobs.map((j) => ({ ...j }));
  }

  updateExportJob(id: string, patch: Partial<CatalogExportJob>): { ok: true; job: CatalogExportJob } | { ok: false; error: string } {
    const job = this.catalogExportJobs.find((j) => j.id === id);
    if (!job) return { ok: false, error: 'Job introuvable.' };
    Object.assign(job, patch);
    job.updatedAt = new Date().toISOString();
    this.save();
    return { ok: true, job };
  }

  // ============================================================================
  // Sales Channels module (CDC_CANAUX_VENTE)
  // ============================================================================

  listSalesChannels(actor: PublicStaffUser): SalesChannel[] {
    return this.salesChannels.map((c) => clone(c));
  }

  getSalesChannel(id: string): SalesChannel | undefined {
    return this.salesChannels.find((c) => c.id === id);
  }

  createSalesChannel(
    actor: PublicStaffUser,
    input: { code: string; name: string; type: SalesChannel['type']; description?: string },
  ): { ok: true; channel: SalesChannel } | { ok: false; error: string } {
    const code = input.code.trim().toUpperCase();
    const name = input.name.trim();
    if (!code || !name) return { ok: false, error: 'Code et nom requis.' };
    if (this.salesChannels.some((c) => c.code === code)) {
      return { ok: false, error: `Le code "${code}" existe déjà.` };
    }
    const now = new Date().toISOString();
    const channel: SalesChannel = {
      id: `chan-${crypto.randomUUID().slice(0, 8)}`,
      tenantId: actor.storeIds[0] ?? '',
      code,
      name,
      type: input.type,
      description: input.description,
      status: 'DRAFT',
      createdAt: now,
      updatedAt: now,
      version: 1,
    };
    this.salesChannels.push(channel);
    this.bumpVersion();
    this.addAudit({
      entityType: 'category',
      entityId: channel.id,
      action: 'channel.create',
      actorId: actor.id,
      actorName: actor.name,
      storeId: null,
      summary: `Création canal ${channel.name} (${channel.code})`,
    });
    this.save();
    return { ok: true, channel: clone(channel) };
  }

  updateSalesChannel(
    actor: PublicStaffUser,
    id: string,
    patch: Partial<SalesChannel>,
  ): { ok: true; channel: SalesChannel } | { ok: false; error: string } {
    const channel = this.salesChannels.find((c) => c.id === id);
    if (!channel) return { ok: false, error: 'Canal introuvable.' };
    if (patch.name !== undefined) channel.name = String(patch.name).trim().slice(0, 150);
    if (patch.description !== undefined) channel.description = patch.description;
    if (patch.status !== undefined) channel.status = patch.status;
    channel.version = (channel.version ?? 1) + 1;
    channel.updatedAt = new Date().toISOString();
    this.bumpVersion();
    this.addAudit({
      entityType: 'category',
      entityId: id,
      action: 'channel.update',
      actorId: actor.id,
      actorName: actor.name,
      storeId: null,
      summary: `Mise à jour canal ${channel.name}`,
    });
    this.save();
    return { ok: true, channel: clone(channel) };
  }

  setSalesChannelStatus(
    actor: PublicStaffUser,
    id: string,
    status: SalesChannel['status'],
  ): { ok: true; channel: SalesChannel } | { ok: false; error: string } {
    const channel = this.salesChannels.find((c) => c.id === id);
    if (!channel) return { ok: false, error: 'Canal introuvable.' };
    channel.status = status;
    channel.version = (channel.version ?? 1) + 1;
    channel.updatedAt = new Date().toISOString();
    this.bumpVersion();
    this.addAudit({
      entityType: 'category',
      entityId: id,
      action: status === 'ARCHIVED' ? 'channel.archive' : 'channel.status',
      actorId: actor.id,
      actorName: actor.name,
      storeId: null,
      summary: `Canal ${channel.name} → ${status}`,
    });
    this.save();
    return { ok: true, channel: clone(channel) };
  }

  listBoutiqueSalesChannels(actor: PublicStaffUser): BoutiqueSalesChannel[] {
    return this.boutiqueSalesChannels.map((b) => clone(b));
  }

  attachBoutiqueChannel(
    actor: PublicStaffUser,
    boutiqueId: string,
    channelId: string,
  ): { ok: true; association: BoutiqueSalesChannel } | { ok: false; error: string } {
    const existing = this.boutiqueSalesChannels.find((b) => b.boutiqueId === boutiqueId && b.channelId === channelId);
    if (existing) return { ok: false, error: 'Cette boutique est déjà associée à ce canal.' };
    const now = new Date().toISOString();
    const association: BoutiqueSalesChannel = {
      id: `bchan-${crypto.randomUUID().slice(0, 8)}`,
      tenantId: actor.storeIds[0] ?? '',
      boutiqueId,
      channelId,
      status: 'ACTIVE',
      activatedAt: now,
      createdAt: now,
      updatedAt: now,
    };
    this.boutiqueSalesChannels.push(association);
    this.bumpVersion();
    this.save();
    return { ok: true, association: clone(association) };
  }

  detachBoutiqueChannel(
    actor: PublicStaffUser,
    boutiqueId: string,
    channelId: string,
  ): { ok: true } | { ok: false; error: string } {
    const idx = this.boutiqueSalesChannels.findIndex((b) => b.boutiqueId === boutiqueId && b.channelId === channelId);
    if (idx === -1) return { ok: false, error: 'Association introuvable.' };
    this.boutiqueSalesChannels[idx].status = 'INACTIVE';
    this.boutiqueSalesChannels[idx].deactivatedAt = new Date().toISOString();
    this.bumpVersion();
    this.save();
    return { ok: true };
  }

  seedSalesChannels(): void {
    if (this.salesChannels.length > 0) return;
    const now = new Date().toISOString();
    const channels: Array<{ code: string; name: string; type: SalesChannel['type'] }> = [
      { code: 'POS', name: 'Point de vente', type: 'POS' },
      { code: 'WEB', name: 'Site web', type: 'WEB' },
      { code: 'MOBILE', name: 'Application mobile', type: 'MOBILE' },
      { code: 'ASSISTED', name: 'Vente assistée', type: 'ASSISTED' },
      { code: 'MARKETPLACE', name: 'Marketplace', type: 'MARKETPLACE' },
      { code: 'MANUAL', name: 'Vente administrative', type: 'MANUAL' },
      { code: 'B2B', name: 'Vente B2B', type: 'B2B' },
    ];
    this.salesChannels = channels.map((c, i) => ({
      id: `chan-${i + 1}`,
      tenantId: '',
      code: c.code,
      name: c.name,
      type: c.type,
      status: 'ACTIVE',
      createdAt: now,
      updatedAt: now,
      version: 1,
    }));
  }

  // ============================================================================
  // Exploitants module (CDC_M02)
  // ============================================================================

  listExploitants(actor: PublicStaffUser): Exploitant[] {
    return this.exploitants.map((e) => clone(e));
  }

  getExploitant(id: string): Exploitant | undefined {
    return this.exploitants.find((e) => e.id === id);
  }

  createExploitant(
    actor: PublicStaffUser,
    input: Partial<Exploitant>,
  ): { ok: true; exploitant: Exploitant } | { ok: false; error: string } {
    const name = input.name?.trim();
    const code = input.code?.trim().toUpperCase();
    if (!name || !code) return { ok: false, error: 'Nom et code requis.' };
    if (this.exploitants.some((e) => e.code === code)) {
      return { ok: false, error: `Le code "${code}" existe déjà.` };
    }
    const now = new Date().toISOString();
    const exploitant: Exploitant = {
      id: `expl-${crypto.randomUUID().slice(0, 8)}`,
      tenantId: actor.storeIds[0] ?? '',
      name,
      code,
      legalForm: input.legalForm ?? 'INDIVIDUAL',
      registrationNumber: input.registrationNumber,
      taxId: input.taxId,
      rcsNumber: input.rcsNumber,
      status: 'DRAFT',
      country: input.country ?? 'MG',
      address: input.address,
      phone: input.phone,
      email: input.email,
      storeIds: input.storeIds ?? [],
      createdAt: now,
      updatedAt: now,
      version: 1,
    };
    this.exploitants.push(exploitant);
    this.bumpVersion();
    this.addAudit({
      entityType: 'category',
      entityId: exploitant.id,
      action: 'exploitant.create',
      actorId: actor.id,
      actorName: actor.name,
      storeId: null,
      summary: `Création exploitant ${exploitant.name}`,
    });
    this.save();
    return { ok: true, exploitant: clone(exploitant) };
  }

  updateExploitant(
    actor: PublicStaffUser,
    id: string,
    patch: Partial<Exploitant>,
  ): { ok: true; exploitant: Exploitant } | { ok: false; error: string } {
    const exploitant = this.exploitants.find((e) => e.id === id);
    if (!exploitant) return { ok: false, error: 'Exploitant introuvable.' };
    if (patch.name !== undefined) exploitant.name = String(patch.name).trim().slice(0, 150);
    if (patch.legalForm !== undefined) exploitant.legalForm = patch.legalForm;
    if (patch.status !== undefined) exploitant.status = patch.status;
    if (patch.country !== undefined) exploitant.country = patch.country;
    exploitant.version = (exploitant.version ?? 1) + 1;
    exploitant.updatedAt = new Date().toISOString();
    this.bumpVersion();
    this.addAudit({
      entityType: 'category',
      entityId: id,
      action: 'exploitant.update',
      actorId: actor.id,
      actorName: actor.name,
      storeId: null,
      summary: `Mise à jour exploitant ${exploitant.name}`,
    });
    this.save();
    return { ok: true, exploitant: clone(exploitant) };
  }

  setExploitantStatus(
    actor: PublicStaffUser,
    id: string,
    status: Exploitant['status'],
  ): { ok: true; exploitant: Exploitant } | { ok: false; error: string } {
    const exploitant = this.exploitants.find((e) => e.id === id);
    if (!exploitant) return { ok: false, error: 'Exploitant introuvable.' };
    exploitant.status = status;
    exploitant.version = (exploitant.version ?? 1) + 1;
    exploitant.updatedAt = new Date().toISOString();
    this.bumpVersion();
    this.addAudit({
      entityType: 'category',
      entityId: id,
      action: 'exploitant.status',
      actorId: actor.id,
      actorName: actor.name,
      storeId: null,
      summary: `Exploitant ${exploitant.name} → ${status}`,
    });
    this.save();
    return { ok: true, exploitant: clone(exploitant) };
  }

  addExploitantDocument(
    actor: PublicStaffUser,
    exploitantId: string,
    input: { type: ExploitantDocument['type']; fileName: string; fileUrl?: string },
  ): { ok: true; document: ExploitantDocument } | { ok: false; error: string } {
    const exploitant = this.exploitants.find((e) => e.id === exploitantId);
    if (!exploitant) return { ok: false, error: 'Exploitant introuvable.' };
    const doc: ExploitantDocument = {
      id: `doc-${crypto.randomUUID().slice(0, 8)}`,
      exploitantId,
      type: input.type,
      fileName: input.fileName,
      fileUrl: input.fileUrl,
      status: 'PENDING',
      createdAt: new Date().toISOString(),
    };
    this.exploitantDocuments.push(doc);
    this.save();
    return { ok: true, document: clone(doc) };
  }

  listExploitantDocuments(exploitantId: string): ExploitantDocument[] {
    return this.exploitantDocuments.filter((d) => d.exploitantId === exploitantId).map((d) => clone(d));
  }

  // M00 — Memberships / contextes
  createMembership(
    actor: PublicStaffUser,
    input: {
      userId: string;
      organizationId: string;
      boutiqueId?: string;
      serviceId?: string;
      role: string;
      status?: Membership['status'];
      validFrom?: string;
      validUntil?: string;
    },
  ): { ok: true; membership: Membership } | { ok: false; error: string } {
    const organization = this.exploitants.find((e) => e.id === input.organizationId);
    if (!organization) return { ok: false, error: 'Organisation introuvable.' };
    if (input.boutiqueId && !this.stores.some((s) => s.id === input.boutiqueId)) {
      return { ok: false, error: 'Boutique introuvable.' };
    }
    const membership: Membership = {
      id: `mem-${crypto.randomUUID().slice(0, 8)}`,
      userId: input.userId,
      organizationId: input.organizationId,
      boutiqueId: input.boutiqueId,
      serviceId: input.serviceId,
      role: input.role,
      status: input.status ?? 'INVITED',
      validFrom: input.validFrom,
      validUntil: input.validUntil,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    this.memberships.push(membership);
    this.save();
    return { ok: true, membership: clone(membership) };
  }

  listMemberships(userId: string): Membership[] {
    return this.memberships
      .filter((m) => m.userId === userId)
      .map((m) => clone(m));
  }

  getMembership(id: string): Membership | undefined {
    const m = this.memberships.find((x) => x.id === id);
    return m ? clone(m) : undefined;
  }

  updateMembershipStatus(
    actor: PublicStaffUser,
    id: string,
    status: Membership['status'],
  ): { ok: true; membership: Membership } | { ok: false; error: string } {
    const m = this.memberships.find((x) => x.id === id);
    if (!m) return { ok: false, error: 'Affectation introuvable.' };
    m.status = status;
    m.updatedAt = new Date().toISOString();
    this.save();
    return { ok: true, membership: clone(m) };
  }

  resolveContexts(userId: string): Array<{
    contextId: string;
    organization: { id: string; name: string };
    boutique?: { id: string; name: string };
    serviceId?: string;
    role: string;
    available: boolean;
    reason?: string;
  }> {
    return this.memberships
      .filter((m) => m.userId === userId)
      .map((m) => {
        const org = this.exploitants.find((e) => e.id === m.organizationId);
        const store = m.boutiqueId ? this.stores.find((s) => s.id === m.boutiqueId) : undefined;
        const now = Date.now();
        let available = m.status === 'ACTIVE';
        let reason: string | undefined;
        if (m.status === 'SUSPENDED' || m.status === 'REVOKED') {
          available = false;
          reason = m.status === 'SUSPENDED' ? 'MEMBERSHIP_SUSPENDED' : 'MEMBERSHIP_REVOKED';
        } else if (m.validFrom && new Date(m.validFrom).getTime() > now) {
          available = false;
          reason = 'MEMBERSHIP_NOT_STARTED';
        } else if (m.validUntil && new Date(m.validUntil).getTime() < now) {
          available = false;
          reason = 'MEMBERSHIP_EXPIRED';
        }
        return {
          contextId: m.id,
          organization: { id: m.organizationId, name: org?.name ?? 'Organisation' },
          boutique: store ? { id: store.id, name: store.name } : undefined,
          serviceId: m.serviceId,
          role: m.role,
          available,
          reason,
        };
      });
  }

  // M00 — OneTimeToken (usage unique, expiration)
  private hashToken(token: string): string {
    return crypto.createHash('sha256').update(token).digest('hex');
  }

  createOneTimeToken(
    userId: string | undefined,
    purpose: OneTimeToken['purpose'],
    ttlSeconds: number,
    metadata?: Record<string, unknown>,
  ): { token: string; record: OneTimeToken } {
    const token = crypto.randomBytes(32).toString('base64url');
    const record: OneTimeToken = {
      id: `ott-${crypto.randomUUID().slice(0, 8)}`,
      userId,
      purpose,
      tokenHash: this.hashToken(token),
      expiresAt: new Date(Date.now() + ttlSeconds * 1000).toISOString(),
      metadata,
      createdAt: new Date().toISOString(),
    };
    this.oneTimeTokens.push(record);
    this.save();
    return { token, record: clone(record) };
  }

  consumeOneTimeToken(token: string): { ok: true; record: OneTimeToken } | { ok: false; error: string } {
    const hash = this.hashToken(token);
    const record = this.oneTimeTokens.find((t) => t.tokenHash === hash);
    if (!record) return { ok: false, error: 'Jeton invalide.' };
    if (record.consumedAt) return { ok: false, error: 'Jeton déjà utilisé.' };
    if (new Date(record.expiresAt).getTime() < Date.now()) return { ok: false, error: 'Jeton expiré.' };
    record.consumedAt = new Date().toISOString();
    this.save();
    return { ok: true, record: clone(record) };
  }

  // M00 — MFA (TOTP)
  createMfaFactor(userId: string): { factor: MfaFactor; secret: string; otpauthUrl: string } {
    const secret = generateTotpSecret();
    const factor: MfaFactor = {
      id: `mfa-${crypto.randomUUID().slice(0, 8)}`,
      userId,
      type: 'TOTP',
      secretCiphertext: encryptApplicationSecret(secret),
      status: 'PENDING',
      createdAt: new Date().toISOString(),
    };
    this.mfaFactors = this.mfaFactors.filter((f) => f.userId !== userId);
    this.mfaFactors.push(factor);
    this.save();
    const account = this.staffUsers.find((u) => u.id === userId)?.email ?? userId;
    return { factor: clone(factor), secret, otpauthUrl: buildOtpAuthUrl(secret, account) };
  }

  private decodeMfaSecret(factor: MfaFactor): string {
    const decrypted = decryptApplicationSecret(factor.secretCiphertext);
    if (decrypted) return decrypted;
    // Compatibility path for legacy Base64 records. A successful verification
    // rewrites the factor with authenticated encryption below.
    return Buffer.from(factor.secretCiphertext, 'base64').toString('utf8');
  }

  verifyMfaFactor(userId: string, token: string): { ok: true; factor: MfaFactor } | { ok: false; error: string } {
    const factor = this.mfaFactors.find((f) => f.userId === userId && f.status !== 'DISABLED');
    if (!factor) return { ok: false, error: 'Aucun facteur MFA configuré.' };
    if (!verifyTotp(this.decodeMfaSecret(factor), token)) {
      return { ok: false, error: 'Code MFA invalide.' };
    }
    factor.status = 'VERIFIED';
    factor.verifiedAt = new Date().toISOString();
    if (!factor.secretCiphertext.startsWith('v1:')) {
      factor.secretCiphertext = encryptApplicationSecret(this.decodeMfaSecret(factor));
    }
    this.save();
    return { ok: true, factor: clone(factor) };
  }

  getMfaFactor(userId: string): MfaFactor | undefined {
    const f = this.mfaFactors.find((x) => x.userId === userId && x.status !== 'DISABLED');
    return f ? clone(f) : undefined;
  }

  disableMfaFactor(userId: string): void {
    const factor = this.mfaFactors.find((f) => f.userId === userId);
    if (factor) {
      factor.status = 'DISABLED';
      factor.disabledAt = new Date().toISOString();
      this.save();
    }
  }

  // M00 — Acceptation d'invitation : rattache l'affectation à un compte existant
  acceptInvitation(
    record: OneTimeToken,
    password: string,
  ): { ok: true; user: PublicStaffUser } | { ok: false; error: string } {
    const metadata = record.metadata ?? {};
    const email = typeof metadata.email === 'string' ? metadata.email.toLowerCase() : undefined;
    const membershipId = typeof metadata.membershipId === 'string' ? metadata.membershipId : undefined;
    let user = record.userId ? this.staffUsers.find((u) => u.id === record.userId) : undefined;
    if (!user && email) {
      user = this.staffUsers.find((u) => u.email.toLowerCase() === email);
    }
    if (!user) {
      return { ok: false, error: 'Compte introuvable pour cette invitation.' };
    }
    if (password) {
      const strength = validatePasswordStrength(password);
      if (!strength.ok) return { ok: false, error: strength.error };
      user.passwordHash = hashPassword(password);
    }
    user.active = true;
    if (membershipId) {
      const membership = this.memberships.find((m) => m.id === membershipId);
      if (membership && membership.status === 'INVITED') {
        membership.status = 'ACTIVE';
        membership.updatedAt = new Date().toISOString();
      }
    }
    this.addAudit({
      entityType: 'user',
      entityId: user.id,
      action: 'auth.invitation.accepted',
      actorId: user.id,
      actorName: user.name,
      storeId: null,
      summary: `Acceptation invitation ${user.email}`,
    });
    this.save();
    return { ok: true, user: sanitizeUser(user) };
  }

  createProduct(
    actor: PublicStaffUser,
    input: {
      product: Partial<Product>;
      variants?: Partial<ProductVariant>[];
      initialStock?: number;
    },
  ): { ok: true; product: Product; variants: ProductVariant[] } | { ok: false; error: string } {
    const p = input.product;
    if (!p.storeId || !canAccessStore(actor, p.storeId)) {
      return { ok: false, error: 'Boutique non autorisée pour cet utilisateur.' };
    }
    const store = this.stores.find((s) => s.id === p.storeId);
    const category = this.categories.find((c) => c.id === p.categoryId);
    if (!store) return { ok: false, error: 'Boutique introuvable.' };
    if (!category) return { ok: false, error: 'Catégorie introuvable.' };
    if (category.status !== 'active') {
      return { ok: false, error: 'La catégorie sélectionnée est inactive ou archivée.' };
    }
    if (!p.name?.trim() || !p.sku?.trim() || !p.reference?.trim()) {
      return { ok: false, error: 'Nom, SKU et référence du produit obligatoires.' };
    }

    // Invariants: reference / SKU / barcode must be unique across the catalog.
    const sku = p.sku.trim();
    const reference = p.reference.trim();
    const barcode = p.barcode?.trim() || '';
    const uniquenessError = this.checkProductUniqueness(undefined, { sku, reference, barcode });
    if (uniquenessError) return { ok: false, error: uniquenessError };

    // The publication state machine derives `published` from `status` (see setProductStatus).
    const initialStatus: ProductStatus =
      p.status === 'ready' || p.status === 'active' || p.status === 'archived' || p.status === 'draft'
        ? p.status
        : 'draft';
    const wantsPublished = Boolean(p.published ?? initialStatus === 'active');
    if (wantsPublished && initialStatus === 'draft') {
      return { ok: false, error: 'Un brouillon incomplet ne peut pas être publié. Complétez la fiche puis passez-la à « ready ».' };
    }

    const now = new Date().toISOString();
    const providedImages = p.images?.filter((image) => image.trim()) ?? [];
    // Generate a non-colliding barcode when none is supplied.
    let generatedBarcode = barcode;
    if (!generatedBarcode) {
      do {
        generatedBarcode = `200999${crypto.randomInt(100000, 1000000)}`;
      } while (this.products.some((existing) => existing.barcode === generatedBarcode));
    }
    // Derived state: published is true only for an active (non-draft, non-archived) product.
    const derivedPublished = initialStatus === 'active';

    const productId = `prod-${crypto.randomUUID().slice(0, 8)}`;
    const product: Product = {
      id: productId,
      storeId: store.id,
      categoryId: category.id,
      reference,
      sku,
      barcode: generatedBarcode,
      name: p.name.trim(),
      brand: p.brand?.trim() || store.name,
      description: p.description?.trim() || '',
      type: p.type ?? 'physical',
      price: Math.max(0, Number(p.price ?? 0)),
      tvaRate: Number(p.tvaRate ?? 20),
      status: initialStatus,
      published: derivedPublished,
      marketplaceVisible: Boolean(p.marketplaceVisible ?? true),
      channels: p.channels?.length ? p.channels : ['pos', 'web', 'mobile', 'marketplace'],
      images: providedImages.length
        ? providedImages
        : [getCatalogProductCover(store.id, p.name.trim(), productId)],
      attributes: p.attributes ?? {},
      isNew: true,
      rating: 4.8,
      reviewCount: 0,
      salesCount: 0,
      createdAt: now,
      updatedAt: now,
      version: 1,
      // Carry through enriched fields when provided.
      costPrice: p.costPrice !== undefined ? Math.max(0, Number(p.costPrice)) : undefined,
      wholesalePrice: p.wholesalePrice !== undefined ? Math.max(0, Number(p.wholesalePrice)) : undefined,
      minPrice: p.minPrice !== undefined ? Math.max(0, Number(p.minPrice)) : undefined,
      slug: p.slug?.trim() || undefined,
      seoTitle: p.seoTitle?.trim() || undefined,
      seoDescription: p.seoDescription?.trim() || undefined,
      warrantyMonths: p.warrantyMonths !== undefined ? Math.max(0, Math.round(Number(p.warrantyMonths))) : undefined,
      warrantyProvider: p.warrantyProvider?.trim() || undefined,
      marketplaceOwner: p.marketplaceOwner ?? undefined,
      marketplaceCommissionRate:
        p.marketplaceCommissionRate !== undefined ? Math.max(0, Number(p.marketplaceCommissionRate)) : undefined,
      requiresSerialOrLot: Boolean(p.requiresSerialOrLot ?? (p.type === 'variant')),
      // Enriched fields from CDC-PRODUCT wizard.
      shortDescription: p.shortDescription?.trim() || undefined,
      descriptionFR: p.descriptionFR?.trim() || undefined,
      descriptionMG: p.descriptionMG?.trim() || undefined,
      condition: p.condition ?? 'NEW',
      isActive: p.isActive ?? true,
      manageStock: p.manageStock ?? true,
      alertThreshold: p.alertThreshold !== undefined ? Math.max(0, Number(p.alertThreshold)) : undefined,
      promoPrice: p.promoPrice !== undefined ? Math.max(0, Number(p.promoPrice)) : undefined,
      promoStartAt: p.promoStartAt || undefined,
      promoEndAt: p.promoEndAt || undefined,
      marginRate: p.marginRate !== undefined ? Number(p.marginRate) : undefined,
      commercialTitle: p.commercialTitle?.trim() || undefined,
      metaKeywords: p.metaKeywords?.length ? p.metaKeywords : undefined,
      warrantyConditions: p.warrantyConditions?.trim() || undefined,
      marketplaceSellerId: p.marketplaceSellerId || undefined,
      moderationStatus: p.moderationStatus || undefined,
      variantAxes: p.variantAxes?.length ? p.variantAxes : undefined,
      rentalDays: p.rentalDays !== undefined ? Math.max(0, Number(p.rentalDays)) : undefined,
      rentalUnit: p.rentalUnit || undefined,
      rentalTariff: p.rentalTariff !== undefined ? Math.max(0, Number(p.rentalTariff)) : undefined,
      rentalCaution: p.rentalCaution !== undefined ? Math.max(0, Number(p.rentalCaution)) : undefined,
      rentalMinDuration: p.rentalMinDuration !== undefined ? Math.max(0, Number(p.rentalMinDuration)) : undefined,
      rentalMaxDuration: p.rentalMaxDuration !== undefined ? Math.max(0, Number(p.rentalMaxDuration)) : undefined,
      bundleItems: p.bundleItems?.length ? p.bundleItems : undefined,
      bundlePrice: p.bundlePrice !== undefined ? Math.max(0, Number(p.bundlePrice)) : undefined,
      serviceDuration: p.serviceDuration !== undefined ? Math.max(0, Number(p.serviceDuration)) : undefined,
      serviceMode: p.serviceMode || undefined,
      serviceLocation: p.serviceLocation || undefined,
      serviceRequiresAppointment: p.serviceRequiresAppointment ?? undefined,
      serviceCapacity: p.serviceCapacity !== undefined ? Math.max(0, Number(p.serviceCapacity)) : undefined,
      subscriptionPeriod: p.subscriptionPeriod || undefined,
      subscriptionPrice: p.subscriptionPrice !== undefined ? Math.max(0, Number(p.subscriptionPrice)) : undefined,
      subscriptionDuration: p.subscriptionDuration !== undefined ? Math.max(0, Number(p.subscriptionDuration)) : undefined,
      subscriptionAutoRenew: p.subscriptionAutoRenew ?? undefined,
      subscriptionSuspendAllowed: p.subscriptionSuspendAllowed ?? undefined,
      subscriptionCancelAllowed: p.subscriptionCancelAllowed ?? undefined,
      digitalDeliveryMode: p.digitalDeliveryMode || undefined,
      digitalLicenseKey: p.digitalLicenseKey || undefined,
      digitalMaxDownloads: p.digitalMaxDownloads !== undefined ? Math.max(0, Number(p.digitalMaxDownloads)) : undefined,
      digitalActivationMode: p.digitalActivationMode || undefined,
      onDemandDelay: p.onDemandDelay !== undefined ? Math.max(0, Number(p.onDemandDelay)) : undefined,
      onDemandDepositRequired: p.onDemandDepositRequired ?? undefined,
      onDemandDepositAmount: p.onDemandDepositAmount !== undefined ? Math.max(0, Number(p.onDemandDepositAmount)) : undefined,
      weight: p.weight !== undefined ? Math.max(0, Number(p.weight)) : undefined,
      length: p.length !== undefined ? Math.max(0, Number(p.length)) : undefined,
      width: p.width !== undefined ? Math.max(0, Number(p.width)) : undefined,
      height: p.height !== undefined ? Math.max(0, Number(p.height)) : undefined,
      packageWeight: p.packageWeight !== undefined ? Math.max(0, Number(p.packageWeight)) : undefined,
      packageLength: p.packageLength !== undefined ? Math.max(0, Number(p.packageLength)) : undefined,
      packageWidth: p.packageWidth !== undefined ? Math.max(0, Number(p.packageWidth)) : undefined,
      packageHeight: p.packageHeight !== undefined ? Math.max(0, Number(p.packageHeight)) : undefined,
      fragile: p.fragile ?? undefined,
      stackable: p.stackable ?? undefined,
      deliveryEnabled: p.deliveryEnabled ?? undefined,
      pickupEnabled: p.pickupEnabled ?? undefined,
      saleAllowed: p.saleAllowed ?? undefined,
      reservationAllowed: p.reservationAllowed ?? undefined,
      creditSaleAllowed: p.creditSaleAllowed ?? undefined,
      posDiscountAllowed: p.posDiscountAllowed ?? undefined,
      wholesaleAllowed: p.wholesaleAllowed ?? undefined,
      manufacturer: p.manufacturer || undefined,
      model: p.model || undefined,
      range: p.range || undefined,
      traceabilityMode: p.traceabilityMode || undefined,
      stockUnit: p.stockUnit || undefined,
    };

    const allowSizes = categorySupportsSizes(category.id, this.categories);
    const rawVariants = input.variants?.length
      ? input.variants
      : [{ name: 'Standard', color: 'Standard', price: product.price, sku: `${product.sku}-V1` }];

    const createdVariants: ProductVariant[] = [];
    for (let i = 0; i < rawVariants.length; i++) {
      const rv = rawVariants[i];
      if (rv.size && !allowSizes) {
        return {
          ok: false,
          error: 'Les tailles ne sont autorisées que pour les catégories Vêtements et Chaussures.',
        };
      }
      const variantSku = rv.sku?.trim() || `${product.sku}-V${i + 1}`;
      const variantBarcode = rv.barcode?.trim() || `${product.barcode}${i + 1}`;
      const variantUniqueness = this.checkVariantUniqueness(undefined, {
        sku: variantSku,
        barcode: variantBarcode,
      });
      if (variantUniqueness) return { ok: false, error: variantUniqueness };

      const variant: ProductVariant = {
        id: `var-${crypto.randomUUID().slice(0, 8)}`,
        productId: product.id,
        storeId: store.id,
        sku: variantSku,
        barcode: variantBarcode,
        name: rv.name?.trim() || (rv.size ? `${rv.color ?? 'Standard'} · Taille ${rv.size}` : rv.color ?? 'Standard'),
        color: rv.color?.trim() || 'Standard',
        ...(allowSizes && rv.size ? { size: rv.size } : {}),
        price: Math.max(0, Number(rv.price ?? product.price)),
        status: rv.status ?? 'active',
        attributes: rv.attributes ?? {},
      };
      createdVariants.push(variant);

      if (product.type === 'physical' || product.type === 'variant' || product.type === 'bundle') {
        this.stock.push({
          id: `stk-${crypto.randomUUID().slice(0, 8)}`,
          productId: product.id,
          variantId: variant.id,
          storeId: store.id,
          available: Math.max(0, Number(input.initialStock ?? 10)),
          reserved: 0,
          incoming: 0,
          blocked: 0,
          alertThreshold: 5,
        });
      }
    }

    this.products.unshift(product);
    this.variants.push(...createdVariants);
    this.bumpVersion();
    this.addAudit({
      entityType: 'product',
      entityId: product.id,
      action: 'create',
      actorId: actor.id,
      actorName: actor.name,
      storeId: store.id,
      summary: `Création du produit ${product.name} (${product.sku})`,
    });
    this.save();

    return { ok: true, product: clone(product), variants: clone(createdVariants) };
  }

  /** Returns an error message if the reference/SKU/barcode collide with another product, else null. */
  private checkProductUniqueness(
    excludeProductId: string | undefined,
    identifiers: { sku: string; reference: string; barcode: string },
  ): string | null {
    const sku = identifiers.sku.trim().toLowerCase();
    const reference = identifiers.reference.trim().toLowerCase();
    const barcode = identifiers.barcode.trim();
    for (const p of this.products) {
      if (p.id === excludeProductId) continue;
      if (sku && p.sku.trim().toLowerCase() === sku) return `SKU déjà utilisé : ${identifiers.sku}`;
      if (reference && p.reference.trim().toLowerCase() === reference) return `Référence déjà utilisée : ${identifiers.reference}`;
      if (barcode && p.barcode === barcode) return `Code-barres déjà utilisé : ${identifiers.barcode}`;
    }
    return null;
  }

  /** Returns an error message if a variant's SKU/barcode collide with another variant, else null. */
  private checkVariantUniqueness(
    excludeVariantId: string | undefined,
    identifiers: { sku: string; barcode: string },
  ): string | null {
    const sku = identifiers.sku.trim().toLowerCase();
    const barcode = identifiers.barcode.trim();
    for (const v of this.variants) {
      if (v.id === excludeVariantId) continue;
      if (sku && v.sku.trim().toLowerCase() === sku) return `SKU de variante déjà utilisé : ${identifiers.sku}`;
      if (barcode && v.barcode === barcode) return `Code-barres de variante déjà utilisé : ${identifiers.barcode}`;
    }
    return null;
  }

  /**
   * DRAFT → READY → PUBLISHED (active) → ARCHIVED state machine.
   * `published` is derived: only `active` implies published=true.
   * Completeness gate: READY requires description and at least one channel;
   * PUBLISHED additionally requires a price > 0.
   */
  setProductStatus(
    actor: PublicStaffUser,
    productId: string,
    nextStatus: ProductStatus,
    reason?: string,
  ): { ok: true; product: Product } | { ok: false; error: string } {
    const product = this.products.find((p) => p.id === productId);
    if (!product) return { ok: false, error: 'Produit introuvable.' };
    if (!canAccessStore(actor, product.storeId)) return { ok: false, error: 'Boutique non autorisée.' };

    const allowed: Record<ProductStatus, ProductStatus[]> = {
      draft: ['ready', 'archived', 'pending_approval'],
      ready: ['active', 'draft', 'archived', 'pending_approval'],
      active: ['archived', 'ready', 'inactive', 'suspended'],
      inactive: ['active', 'archived', 'ready'],
      pending_approval: ['published', 'ready', 'archived', 'suspended'],
      published: ['active', 'suspended', 'archived', 'ready'],
      suspended: ['active', 'archived', 'ready'],
      archived: ['draft', 'ready', 'active'],
    };
    if (!allowed[product.status].includes(nextStatus)) {
      return { ok: false, error: `Transition interdite : ${product.status} → ${nextStatus}.` };
    }

    if (nextStatus === 'ready' || nextStatus === 'active') {
      if (!product.description || !product.description.trim()) {
        return { ok: false, error: 'La fiche doit avoir une description avant d’être prête/publiée.' };
      }
      if (!product.channels.length) {
        return { ok: false, error: 'Au moins un canal de vente doit être sélectionné.' };
      }
    }
    if (nextStatus === 'active') {
      if (!Number.isFinite(product.price) || product.price <= 0) {
        return { ok: false, error: 'Le prix doit être supérieur à zéro pour publier.' };
      }
    }

    const previousStatus = product.status;
    product.status = nextStatus;
    product.published = nextStatus === 'active';
    product.version = (product.version ?? 1) + 1;
    product.updatedAt = new Date().toISOString();
    this.bumpVersion();
    this.addAudit({
      entityType: 'product',
      entityId: product.id,
      action: `status.${previousStatus}.${nextStatus}`,
      actorId: actor.id,
      actorName: actor.name,
      storeId: product.storeId,
      summary: `Produit ${product.name} : ${previousStatus} → ${nextStatus}${reason ? ` — ${reason}` : ''}`,
    });
    this.save();
    return { ok: true, product: clone(product) };
  }

  // --- Enriched catalog engine: media, suppliers, locations, lots, price history, publications ---

  listProductMedia(actor: PublicStaffUser, productId: string): ProductMedia[] {
    const product = this.products.find((p) => p.id === productId);
    if (!product || !canAccessStore(actor, product.storeId)) return [];
    return this.productMedia.filter((m) => m.productId === productId).map((m) => clone(m));
  }

  addProductMedia(
    actor: PublicStaffUser,
    input: {
      productId: string;
      variantId?: string;
      kind: 'image' | 'document' | 'video';
      url: string;
      fileName?: string;
      mimeType?: string;
      sizeBytes?: number;
      alt?: string;
      isPrimary?: boolean;
    },
  ): { ok: true; media: ProductMedia } | { ok: false; error: string } {
    const product = this.products.find((p) => p.id === input.productId);
    if (!product) return { ok: false, error: 'Produit introuvable.' };
    if (!canAccessStore(actor, product.storeId)) return { ok: false, error: 'Boutique non autorisée.' };
    if (!input.url?.trim()) return { ok: false, error: 'URL du média obligatoire.' };

    const order = this.productMedia.filter((m) => m.productId === product.id).length;
    const media: ProductMedia = {
      id: `med-${crypto.randomUUID().slice(0, 8)}`,
      productId: product.id,
      variantId: input.variantId?.trim() || undefined,
      storeId: product.storeId,
      kind: input.kind,
      url: input.url.trim().slice(0, 500),
      fileName: input.fileName?.trim().slice(0, 200) || undefined,
      mimeType: input.mimeType?.trim().slice(0, 100) || undefined,
      sizeBytes: input.sizeBytes !== undefined ? Math.max(0, Math.round(Number(input.sizeBytes))) : undefined,
      alt: input.alt?.trim().slice(0, 200) || undefined,
      order,
      isPrimary: Boolean(input.isPrimary ?? order === 0),
      createdAt: new Date().toISOString(),
    };
    this.productMedia.push(media);
    this.addAudit({
      entityType: 'product',
      entityId: product.id,
      action: 'media.add',
      actorId: actor.id,
      actorName: actor.name,
      storeId: product.storeId,
      summary: `Ajout média (${media.kind}) au produit ${product.name}`,
    });
    this.save();
    return { ok: true, media: clone(media) };
  }

  upsertSupplierProduct(
    actor: PublicStaffUser,
    input: {
      id?: string;
      productId: string;
      supplierName: string;
      supplierReference?: string;
      leadTimeDays?: number;
      minOrderQuantity?: number;
      purchasePrice?: number;
      isPrimary?: boolean;
    },
  ): { ok: true; supplier: SupplierProduct } | { ok: false; error: string } {
    const product = this.products.find((p) => p.id === input.productId);
    if (!product) return { ok: false, error: 'Produit introuvable.' };
    if (!canAccessStore(actor, product.storeId)) return { ok: false, error: 'Boutique non autorisée.' };
    if (!input.supplierName?.trim()) return { ok: false, error: 'Nom du fournisseur obligatoire.' };
    const now = new Date().toISOString();

    if (input.id) {
      const existing = this.supplierProducts.find((s) => s.id === input.id);
      if (!existing) return { ok: false, error: 'Fournisseur produit introuvable.' };
      existing.supplierName = input.supplierName.trim().slice(0, 160);
      existing.supplierReference = input.supplierReference?.trim().slice(0, 80) || undefined;
      existing.leadTimeDays = input.leadTimeDays !== undefined ? Math.max(0, Math.round(Number(input.leadTimeDays))) : undefined;
      existing.minOrderQuantity = input.minOrderQuantity !== undefined ? Math.max(0, Math.round(Number(input.minOrderQuantity))) : undefined;
      existing.purchasePrice = input.purchasePrice !== undefined ? Math.max(0, Number(input.purchasePrice)) : undefined;
      existing.isPrimary = Boolean(input.isPrimary);
      existing.updatedAt = now;
      this.save();
      return { ok: true, supplier: clone(existing) };
    }

    const supplier: SupplierProduct = {
      id: `spl-${crypto.randomUUID().slice(0, 8)}`,
      productId: product.id,
      storeId: product.storeId,
      supplierName: input.supplierName.trim().slice(0, 160),
      supplierReference: input.supplierReference?.trim().slice(0, 80) || undefined,
      leadTimeDays: input.leadTimeDays !== undefined ? Math.max(0, Math.round(Number(input.leadTimeDays))) : undefined,
      minOrderQuantity: input.minOrderQuantity !== undefined ? Math.max(0, Math.round(Number(input.minOrderQuantity))) : undefined,
      purchasePrice: input.purchasePrice !== undefined ? Math.max(0, Number(input.purchasePrice)) : undefined,
      isPrimary: Boolean(input.isPrimary),
      createdAt: now,
      updatedAt: now,
    };
    this.supplierProducts.push(supplier);
    this.save();
    return { ok: true, supplier: clone(supplier) };
  }

  addInventoryLocation(
    actor: PublicStaffUser,
    input: { storeId: string; name: string; code: string; kind: InventoryLocation['kind']; parentId?: string },
  ): { ok: true; location: InventoryLocation } | { ok: false; error: string } {
    if (!canAccessStore(actor, input.storeId)) return { ok: false, error: 'Boutique non autorisée.' };
    if (!input.name?.trim() || !input.code?.trim()) return { ok: false, error: 'Nom et code d’emplacement obligatoires.' };
    if (this.inventoryLocations.some((l) => l.storeId === input.storeId && l.code.toLowerCase() === input.code.trim().toLowerCase())) {
      return { ok: false, error: 'Code d’emplacement déjà utilisé dans cette boutique.' };
    }
    const location: InventoryLocation = {
      id: `loc-${crypto.randomUUID().slice(0, 8)}`,
      storeId: input.storeId,
      name: input.name.trim().slice(0, 120),
      code: input.code.trim().slice(0, 40),
      kind: input.kind,
      parentId: input.parentId?.trim() || undefined,
      active: true,
      createdAt: new Date().toISOString(),
    };
    this.inventoryLocations.push(location);
    this.save();
    return { ok: true, location: clone(location) };
  }

  addStockLot(
    actor: PublicStaffUser,
    input: { productId: string; variantId: string; kind: StockLot['kind']; code: string; lotNumber?: string; expiresAt?: string },
  ): { ok: true; lot: StockLot } | { ok: false; error: string } {
    const variant = this.variants.find((v) => v.id === input.variantId);
    if (!variant) return { ok: false, error: 'Variante introuvable.' };
    const product = this.products.find((p) => p.id === variant.productId);
    if (!product || !canAccessStore(actor, product.storeId)) return { ok: false, error: 'Produit non autorisé.' };
    if (!input.code?.trim()) return { ok: false, error: 'Code de série/lot obligatoire.' };
    if (this.stockLots.some((l) => l.code.toLowerCase() === input.code.trim().toLowerCase())) {
      return { ok: false, error: 'Ce code de série/lot existe déjà.' };
    }
    const lot: StockLot = {
      id: `lot-${crypto.randomUUID().slice(0, 8)}`,
      productId: product.id,
      variantId: variant.id,
      storeId: product.storeId,
      kind: input.kind,
      code: input.code.trim().slice(0, 80),
      lotNumber: input.lotNumber?.trim().slice(0, 80) || undefined,
      expiresAt: input.expiresAt?.trim() || undefined,
      status: 'available',
      createdAt: new Date().toISOString(),
    };
    this.stockLots.push(lot);
    this.save();
    return { ok: true, lot: clone(lot) };
  }

  /** Updates a price field and records a before/after history entry (P1 prix/fiscalité). */
  updateProductPrice(
    actor: PublicStaffUser,
    productId: string,
    field: ProductPriceHistory['field'],
    newValue: number,
    reason?: string,
  ): { ok: true; product: Product } | { ok: false; error: string } {
    const product = this.products.find((p) => p.id === productId);
    if (!product) return { ok: false, error: 'Produit introuvable.' };
    if (!canAccessStore(actor, product.storeId)) return { ok: false, error: 'Boutique non autorisée.' };
    const value = Number(newValue);
    if (!Number.isFinite(value) || value < 0) return { ok: false, error: 'Valeur de prix invalide.' };

    const fieldKey: keyof Product =
      field === 'price' ? 'price' : field === 'promoPrice' ? 'promoPrice' : field === 'costPrice' ? 'costPrice' : field === 'wholesalePrice' ? 'wholesalePrice' : 'tvaRate';
    const oldValue = Number((product[fieldKey] as number | undefined) ?? 0);

    const history: ProductPriceHistory = {
      id: `ph-${crypto.randomUUID().slice(0, 8)}`,
      productId: product.id,
      field,
      oldValue,
      newValue: value,
      reason: reason?.trim().slice(0, 200) || undefined,
      actorId: actor.id,
      actorName: actor.name,
      createdAt: new Date().toISOString(),
    };
    this.priceHistory.unshift(history);
    if (this.priceHistory.length > 500) this.priceHistory.length = 500;

    (product as unknown as Record<string, unknown>)[fieldKey] = value;
    product.updatedAt = new Date().toISOString();
    this.bumpVersion();
    this.addAudit({
      entityType: 'product',
      entityId: product.id,
      action: `price.${field}`,
      actorId: actor.id,
      actorName: actor.name,
      storeId: product.storeId,
      summary: `Prix ${field} ${oldValue} → ${value} pour ${product.name}${reason ? ` — ${reason}` : ''}`,
    });
    this.save();
    return { ok: true, product: clone(product) };
  }

  listPriceHistory(actor: PublicStaffUser, productId: string): ProductPriceHistory[] {
    const product = this.products.find((p) => p.id === productId);
    if (!product || !canAccessStore(actor, product.storeId)) return [];
    return this.priceHistory.filter((h) => h.productId === productId).map((h) => clone(h));
  }

  upsertPublication(
    actor: PublicStaffUser,
    input: { productId: string; channel: ChannelType; storeId: string; published: boolean; visibility?: ProductPublication['visibility'] },
  ): { ok: true; publication: ProductPublication } | { ok: false; error: string } {
    const product = this.products.find((p) => p.id === input.productId);
    if (!product) return { ok: false, error: 'Produit introuvable.' };
    if (!canAccessStore(actor, input.storeId)) return { ok: false, error: 'Boutique non autorisée.' };
    const now = new Date().toISOString();

    const existing = this.publications.find((pub) => pub.productId === product.id && pub.channel === input.channel && pub.storeId === input.storeId);
    if (existing) {
      existing.published = Boolean(input.published);
      existing.visibility = input.visibility ?? existing.visibility ?? 'public';
      existing.updatedAt = now;
      if (existing.published) existing.publishedAt = now;
      this.save();
      return { ok: true, publication: clone(existing) };
    }
    const publication: ProductPublication = {
      id: `pub-${crypto.randomUUID().slice(0, 8)}`,
      productId: product.id,
      channel: input.channel,
      storeId: input.storeId,
      published: Boolean(input.published),
      visibility: input.visibility ?? 'public',
      publishedAt: input.published ? now : undefined,
      updatedAt: now,
    };
    this.publications.push(publication);
    this.save();
    return { ok: true, publication: clone(publication) };
  }

  duplicateProduct(
    actor: PublicStaffUser,
    productId: string,
  ): { ok: true; product: Product; variants: ProductVariant[] } | { ok: false; error: string } {
    const source = this.products.find((p) => p.id === productId);
    if (!source) return { ok: false, error: 'Produit introuvable.' };
    if (!canAccessStore(actor, source.storeId)) return { ok: false, error: 'Boutique non autorisée.' };

    const sourceVariants = this.variants.filter((v) => v.productId === source.id);
    const suffix = crypto.randomInt(100, 1000);

    return this.createProduct(actor, {
      product: {
        ...source,
        name: `${source.name} (Copie)`,
        sku: `${source.sku}-CP${suffix}`,
        reference: `${source.reference}-CP${suffix}`,
        barcode: `${source.barcode.slice(0, 9)}${suffix}`,
        published: false,
        status: 'draft',
      },
      variants: sourceVariants.map((v, i) => ({
        ...v,
        sku: `${source.sku}-CP${suffix}-V${i + 1}`,
        barcode: `${source.barcode.slice(0, 9)}${suffix}${i + 1}`,
      })),
      initialStock: 0,
    });
  }

  recordStockMovement(
    actor: PublicStaffUser,
    input: {
      variantId: string;
      type: StockMovement['type'];
      quantity: number;
      reference: string;
      note: string;
      targetStoreId?: string;
    },
  ): { ok: true; movement: StockMovement; stock: StockRecord; transferMovements?: StockMovement[] } | { ok: false; error: string } {
    const variant = this.variants.find((v) => v.id === input.variantId);
    if (!variant) return { ok: false, error: 'Variante introuvable.' };
    const product = this.products.find((p) => p.id === variant.productId);
    if (!product) return { ok: false, error: 'Produit introuvable.' };
    if (!canAccessStore(actor, product.storeId)) return { ok: false, error: 'Boutique non autorisée.' };

    if (product.type === 'digital' || product.type === 'service') {
      return { ok: false, error: 'Aucun mouvement de stock physique autorisé pour un produit numérique ou service.' };
    }

    const stk = this.stock.find((s) => s.variantId === variant.id);
    if (!stk) return { ok: false, error: 'Fiche de stock introuvable.' };

    const qty = Math.trunc(Number(input.quantity));
    if (!Number.isFinite(qty) || qty <= 0) {
      return { ok: false, error: 'La quantité doit être un entier strictement positif.' };
    }

    // Transfer requires an explicit, different, authorized target store and creates
    // two linked movements (source out + destination in) — never a silent one-sided removal.
    if (input.type === 'transfer') {
      const targetStoreId = String(input.targetStoreId ?? '').trim();
      if (!targetStoreId) {
        return { ok: false, error: 'Le transfert nécessite une boutique de destination.' };
      }
      if (targetStoreId === product.storeId) {
        return { ok: false, error: 'La boutique de destination doit être différente de la source.' };
      }
      if (!canAccessStore(actor, targetStoreId)) {
        return { ok: false, error: 'Boutique de destination non autorisée.' };
      }
      if (!this.stores.some((s) => s.id === targetStoreId)) {
        return { ok: false, error: 'Boutique de destination introuvable.' };
      }
      if (stk.available < qty) {
        return { ok: false, error: `Stock insuffisant pour le transfert (${stk.available} disponible).` };
      }

      return this.recordTransfer(actor, product, variant, stk, qty, input.reference, input.note, targetStoreId);
    }

    if (input.type === 'in') {
      stk.available += qty;
    } else if (input.type === 'out') {
      if (stk.available < qty) {
        return { ok: false, error: `Stock insuffisant (${stk.available} disponible).` };
      }
      stk.available -= qty;
    } else if (input.type === 'adjustment') {
      stk.available = qty;
    }

    const movement: StockMovement = {
      id: `mov-${crypto.randomUUID().slice(0, 8)}`,
      productId: product.id,
      variantId: variant.id,
      storeId: product.storeId,
      type: input.type,
      quantity: qty,
      reference: input.reference.trim() || `MVT-${Date.now()}`,
      note: input.note.trim(),
      userId: actor.id,
      userName: actor.name,
      createdAt: new Date().toISOString(),
    };

    this.stockMovements.unshift(movement);
    this.bumpVersion();
    this.addAudit({
      entityType: 'stock',
      entityId: stk.id,
      action: `movement.${input.type}`,
      actorId: actor.id,
      actorName: actor.name,
      storeId: product.storeId,
      summary: `Mouvement ${input.type} (${qty}) sur ${product.name} — ${variant.name}`,
    });
    this.save();

    return { ok: true, movement: clone(movement), stock: clone(stk) };
  }

  /**
   * Records an atomic transfer: decrements the source store and increments (or
   * lazily creates) the destination store stock, producing two linked movements
   * sharing a transferGroupId so the full source → destination path is auditable.
   */
  private recordTransfer(
    actor: PublicStaffUser,
    product: Product,
    variant: ProductVariant,
    sourceStock: StockRecord,
    qty: number,
    reference: string,
    note: string,
    targetStoreId: string,
  ): { ok: true; movement: StockMovement; stock: StockRecord; transferMovements: StockMovement[] } {
    const now = new Date().toISOString();
    const groupId = `xfer-${crypto.randomUUID().slice(0, 8)}`;
    const trimmedRef = reference.trim() || `MVT-${Date.now()}`;

    // Debit the source.
    sourceStock.available -= qty;
    const outMovement: StockMovement = {
      id: `mov-${crypto.randomUUID().slice(0, 8)}`,
      productId: product.id,
      variantId: variant.id,
      storeId: product.storeId,
      type: 'transfer',
      quantity: qty,
      reference: trimmedRef,
      note: note.trim(),
      userId: actor.id,
      userName: actor.name,
      createdAt: now,
      transferFromStoreId: product.storeId,
      transferGroupId: groupId,
    };

    // Credit the destination (create the stock record if the variant has none there yet).
    let targetStock = this.stock.find((s) => s.variantId === variant.id && s.storeId === targetStoreId);
    if (!targetStock) {
      targetStock = {
        id: `stk-${crypto.randomUUID().slice(0, 8)}`,
        productId: product.id,
        variantId: variant.id,
        storeId: targetStoreId,
        available: 0,
        reserved: 0,
        incoming: 0,
        blocked: 0,
        alertThreshold: 5,
      };
      this.stock.push(targetStock);
    }
    targetStock.available += qty;
    const inMovement: StockMovement = {
      id: `mov-${crypto.randomUUID().slice(0, 8)}`,
      productId: product.id,
      variantId: variant.id,
      storeId: targetStoreId,
      type: 'transfer',
      quantity: qty,
      reference: trimmedRef,
      note: note.trim(),
      userId: actor.id,
      userName: actor.name,
      createdAt: now,
      transferFromStoreId: product.storeId,
      transferGroupId: groupId,
    };

    this.stockMovements.unshift(inMovement, outMovement);
    this.bumpVersion();
    this.addAudit({
      entityType: 'stock',
      entityId: sourceStock.id,
      action: 'movement.transfer',
      actorId: actor.id,
      actorName: actor.name,
      storeId: product.storeId,
      summary: `Transfert ${qty} × ${product.name} (${variant.name}) : ${product.storeId} → ${targetStoreId}`,
    });
    this.save();

    return {
      ok: true,
      movement: clone(outMovement),
      stock: clone(targetStock),
      transferMovements: [clone(outMovement), clone(inMovement)],
    };
  }

  createOrder(input: {
    idempotencyKey: string;
    cartSessionKey?: string;
    customerId?: string;
    customerName: string;
    customerPhone: string;
    customerEmail?: string;
    deliveryMethod: DeliveryMethod;
    deliveryVehicle?: DeliveryVehicle;
    deliveryAddress: string;
    billingAddress?: string;
    pickupStoreId?: string;
    promoCode?: string;
    cashOnDelivery?: boolean;
    notificationChannels?: { email: boolean; sms: boolean; whatsapp: boolean };
    b2bQuoteId?: string;
    source: 'marketplace' | 'pos' | 'b2b';
    items: { variantId: string; quantity: number; overrideUnitPrice?: number }[];
  }): { ok: true; order: Order; deduplicated: boolean } | { ok: false; error: string } {
    const existing = this.orders.find((o) => o.idempotencyKey === input.idempotencyKey);
    if (existing) {
      return { ok: true, order: clone(existing), deduplicated: true };
    }

    if (!input.items.length) {
      return { ok: false, error: 'Le panier est vide.' };
    }

    this.releaseExpiredReservations();

    const builtItems: OrderItem[] = [];
    const storeTotals = new Map<string, { storeName: string; subtotal: number; itemsCount: number }>();
    let hasPhysicalItems = false;

    // First validate all quantities & stock before mutating (NEVER trust arbitrary B2C client prices!)
    for (const reqItem of input.items) {
      const qty = Math.trunc(Number(reqItem.quantity));
      if (qty <= 0) return { ok: false, error: 'Quantité invalide.' };

      const variant = this.variants.find((v) => v.id === reqItem.variantId && v.status === 'active');
      if (!variant) return { ok: false, error: `Variante ${reqItem.variantId} indisponible.` };

      const product = this.products.find((p) => p.id === variant.productId && p.status === 'active');
      if (!product) return { ok: false, error: `Produit ${variant.productId} indisponible.` };

      const store = this.stores.find((s) => s.id === product.storeId && s.status === 'active');
      if (!store) return { ok: false, error: `Boutique ${product.storeId} inactive.` };

      if (product.type === 'physical') {
        hasPhysicalItems = true;
        const stk = this.stock.find((s) => s.variantId === variant.id);
        const heldByOthers = this.stockReservations
          .filter((r) => r.variantId === variant.id && r.cartSessionKey !== input.cartSessionKey)
          .reduce((sum, r) => sum + r.quantity, 0);
        const effectiveAvail = Math.max(0, (stk?.available ?? 0) - heldByOthers);
        if (!stk || effectiveAvail < qty) {
          return {
            ok: false,
            error: `Stock insuffisant pour ${product.name} (${variant.name}) : ${effectiveAvail} disponible(s).`,
          };
        }
      }

      const effectiveUnitPrice =
        input.source === 'b2b' && typeof reqItem.overrideUnitPrice === 'number' && reqItem.overrideUnitPrice > 0
          ? Math.round(reqItem.overrideUnitPrice)
          : getEffectiveVariantPrice(variant);
      const subtotal = effectiveUnitPrice * qty;
      builtItems.push({
        id: `oi-${crypto.randomUUID().slice(0, 8)}`,
        productId: product.id,
        variantId: variant.id,
        storeId: store.id,
        productName: product.name,
        variantName: variant.name,
        sku: variant.sku,
        quantity: qty,
        unitPrice: effectiveUnitPrice,
        originalUnitPrice: variant.price,
        tvaRate: product.tvaRate,
        subtotal,
      });

      const curr = storeTotals.get(store.id) ?? { storeName: store.name, subtotal: 0, itemsCount: 0 };
      curr.subtotal += subtotal;
      curr.itemsCount += qty;
      storeTotals.set(store.id, curr);
    }

    const subtotalRaw = builtItems.reduce((sum, i) => sum + i.subtotal, 0);
    const resolvedVehicle: DeliveryVehicle | undefined =
      input.deliveryMethod === 'delivery'
        ? input.deliveryVehicle === 'voiture'
          ? 'voiture'
          : 'moto'
        : undefined;
    const pricing = calculateCheckoutTotals({
      subtotal: subtotalRaw,
      hasPhysicalItems,
      storeCount: storeTotals.size,
      deliveryMethod: input.deliveryMethod,
      deliveryVehicle: resolvedVehicle,
      promoCode: input.promoCode,
    });

    if (input.promoCode?.trim() && pricing.promoError) {
      return { ok: false, error: pricing.promoError };
    }

    if (input.cartSessionKey) {
      this.stockReservations = this.stockReservations.filter((r) => r.cartSessionKey !== input.cartSessionKey);
    }

    // Reserve/decrement stock atomically
    for (const item of builtItems) {
      const prod = this.products.find((p) => p.id === item.productId);
      if (prod?.type === 'physical') {
        const stk = this.stock.find((s) => s.variantId === item.variantId);
        if (stk) {
          stk.available = Math.max(0, stk.available - item.quantity);
          if (input.source === 'marketplace' || input.source === 'b2b') {
            stk.reserved += item.quantity;
          }
        }
      }
    }

    const pickupStore = input.pickupStoreId
      ? this.stores.find((s) => s.id === input.pickupStoreId)
      : undefined;

    const storeAllocations: OrderStoreAllocation[] = Array.from(storeTotals.entries()).map(([storeId, info]) => ({
      storeId,
      storeName: info.storeName,
      subtotal: info.subtotal,
      status: 'pending',
      itemsCount: info.itemsCount,
    }));

    const estDays = hasPhysicalItems ? (input.deliveryMethod === 'delivery' ? 2 : 0) : 0;
    const estimatedDate = new Date(Date.now() + estDays * 86400 * 1000).toISOString().slice(0, 10);

    const order: Order = {
      id: `ord-${crypto.randomUUID().slice(0, 8)}`,
      orderNumber: `CMD-${String(this.orders.length + 1001)}`,
      idempotencyKey: input.idempotencyKey,
      customerId: input.customerId || 'cust-guest',
      customerName: input.customerName.trim() || 'Client Comptoir',
      customerPhone: input.customerPhone.trim(),
      customerEmail: input.customerEmail?.trim(),
      deliveryMethod: input.deliveryMethod,
      ...(resolvedVehicle ? { deliveryVehicle: resolvedVehicle } : {}),
      deliveryAddress: input.deliveryAddress.trim(),
      billingAddress: (input.billingAddress ?? input.deliveryAddress).trim(),
      ...(pickupStore ? { pickupStoreId: pickupStore.id, pickupStoreName: pickupStore.name } : {}),
      items: builtItems,
      storeAllocations,
      subtotalAmount: pricing.subtotalAmount,
      discountAmount: pricing.discountAmount,
      ...(pricing.appliedPromoCode ? { promoCode: pricing.appliedPromoCode } : {}),
      shippingFee: pricing.shippingFee,
      totalAmount: pricing.totalAmount,
      estimatedDeliveryDate: estimatedDate,
      cashOnDelivery: Boolean(input.cashOnDelivery),
      ...(input.notificationChannels ? { notificationChannels: input.notificationChannels } : {}),
      ...(input.b2bQuoteId ? { b2bQuoteId: input.b2bQuoteId } : {}),
      paymentStatus: 'pending',
      status: 'pending',
      source: input.source,
      createdAt: new Date().toISOString(),
    };

    this.orders.unshift(order);
    this.bumpVersion();

    const cust = this.customers.find((c) => c.id === order.customerId);
    if (cust) {
      cust.orderCount += 1;
      cust.totalSpent += pricing.totalAmount;
    }

    const cli = this.clientAccounts.find((c) => c.customerId === order.customerId);
    if (cli) {
      this.notifications.unshift({
        id: `notif-${crypto.randomUUID().slice(0, 8)}`,
        clientId: cli.id,
        title: `Commande ${order.orderNumber} enregistrée`,
        message: `Montant total : ${pricing.totalAmount.toLocaleString('fr-FR')} Ar. Livraison estimée : ${estimatedDate}.`,
        type: 'order',
        read: false,
        createdAt: new Date().toISOString(),
      });
    }

    this.save();
    return { ok: true, order: clone(order), deduplicated: false };
  }

  confirmPayment(input: {
    orderId: string;
    idempotencyKey: string;
    method: PaymentMethod;
    amount: number;
    reference?: string;
  }): { ok: true; payment: PaymentRecord; order: Order; deduplicated: boolean } | { ok: false; error: string } {
    const existingPay = this.payments.find((p) => p.idempotencyKey === input.idempotencyKey);
    const order = this.orders.find((o) => o.id === input.orderId);
    if (!order) return { ok: false, error: 'Commande introuvable.' };

    if (existingPay) {
      return { ok: true, payment: clone(existingPay), order: clone(order), deduplicated: true };
    }

    if (order.status === 'cancelled' || order.status === 'refunded') {
      return { ok: false, error: 'Impossible de payer une commande annulée ou remboursée.' };
    }

    if (order.paymentStatus === 'paid') {
      return { ok: false, error: 'Cette commande est déjà intégralement payée.' };
    }

    if (input.method === 'credit') {
      const cust = this.customers.find((c) => c.id === order.customerId);
      if (!cust || cust.status === 'blocked') {
        return { ok: false, error: 'Paiement à crédit refusé : client introuvable ou bloqué.' };
      }
    }

    const amount = Number(input.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      return { ok: false, error: 'Montant de paiement invalide.' };
    }

    const payment: PaymentRecord = {
      id: `pay-${crypto.randomUUID().slice(0, 8)}`,
      orderId: order.id,
      idempotencyKey: input.idempotencyKey,
      method: input.method,
      amount,
      status: 'confirmed',
      reference: input.reference?.trim() || `PAY-${Date.now()}`,
      createdAt: new Date().toISOString(),
    };

    this.payments.unshift(payment);
    const totalPaid = this.payments
      .filter((p) => p.orderId === order.id && p.status === 'confirmed')
      .reduce((sum, p) => sum + p.amount, 0);

    order.paymentStatus = totalPaid >= order.totalAmount ? 'paid' : 'partial';
    if (order.paymentStatus === 'paid') {
      order.status = order.source === 'pos' ? 'completed' : 'confirmed';
      for (const alloc of order.storeAllocations) {
        alloc.status = order.status;
      }
      // Release reservation into fulfilled if marketplace
      for (const item of order.items) {
        const prod = this.products.find((p) => p.id === item.productId);
        if (prod?.type === 'physical') {
          const stk = this.stock.find((s) => s.variantId === item.variantId);
          if (stk && stk.reserved >= item.quantity) {
            stk.reserved -= item.quantity;
          }
        }
      }
      const earnedPoints = this.awardLoyaltyPointsForOrder(order, 'Achat validé');
      const cli = this.findClientAccountForOrder(order);
      if (cli) {
        const hasDigital = order.items.some((i) => {
          const p = this.products.find((pr) => pr.id === i.productId);
          return p && (p.type === 'digital' || p.type === 'service');
        });
        const loyaltyNote =
          earnedPoints > 0 ? ` +${earnedPoints.toLocaleString('fr-FR')} points de fidélité cumulés.` : '';
        this.notifications.unshift({
          id: `notif-${crypto.randomUUID().slice(0, 8)}`,
          clientId: cli.id,
          title: `Paiement confirmé (${order.orderNumber})`,
          message:
            (hasDigital
              ? 'Votre paiement est validé et vos contenus numériques sont désormais accessibles dans votre Bibliothèque.'
              : 'Votre paiement est validé. Vos articles sont en cours de préparation.') + loyaltyNote,
          type: hasDigital ? 'digital' : 'order',
          read: false,
          createdAt: new Date().toISOString(),
        });
      }
    }

    this.save();
    return { ok: true, payment: clone(payment), order: clone(order), deduplicated: false };
  }

  /**
   * Server-side payment webhook entrypoint. Idempotent by provider reference:
   * a duplicate delivery returns the existing state with deduplicated=true.
   * Validates the payment status and amount against the order before mutating.
   */
  handlePaymentWebhook(input: {
    provider: string;
    providerReference: string;
    orderId: string;
    amount: number;
    method: PaymentMethod;
    status: 'succeeded' | 'failed';
    signatureValid: boolean;
  }):
    | { ok: true; accepted: boolean; order: Order; payment?: PaymentRecord; deduplicated: boolean }
    | { ok: false; error: string } {
    if (!input.signatureValid) {
      return { ok: false, error: 'Signature webhook invalide.' };
    }
    const order = this.orders.find((o) => o.id === input.orderId);
    if (!order) return { ok: false, error: 'Commande introuvable.' };

    const providerKey = `${input.provider}:${input.providerReference}`;
    const existing = this.payments.find((p) => p.reference === providerKey);
    if (existing) {
      return { ok: true, accepted: true, order: clone(order), payment: clone(existing), deduplicated: true };
    }

    if (input.status === 'failed') {
      this.addAudit({
        entityType: 'payment',
        entityId: order.id,
        action: 'webhook.failed',
        actorId: 'webhook',
        actorName: `${input.provider} webhook`,
        storeId: order.storeAllocations[0]?.storeId ?? null,
        summary: `Paiement échoué pour ${order.orderNumber} (${input.provider})`,
      });
      return { ok: true, accepted: false, order: clone(order), deduplicated: false };
    }

    if (order.status === 'cancelled' || order.status === 'refunded') {
      return { ok: false, error: 'Impossible de confirmer le paiement d’une commande annulée ou remboursée.' };
    }

    const amount = Math.round(Number(input.amount));
    if (!Number.isFinite(amount) || amount <= 0) {
      return { ok: false, error: 'Montant de paiement invalide.' };
    }

    const result = this.confirmPayment({
      orderId: order.id,
      idempotencyKey: `webhook-${providerKey}`,
      method: input.method,
      amount,
      reference: providerKey,
    });
    if (!result.ok) return { ok: false, error: result.error };

    this.addAudit({
      entityType: 'payment',
      entityId: result.payment.id,
      action: 'webhook.confirmed',
      actorId: 'webhook',
      actorName: `${input.provider} webhook`,
      storeId: order.storeAllocations[0]?.storeId ?? null,
      summary: `Paiement confirmé par webhook ${input.provider} pour ${order.orderNumber} (${amount} Ar)`,
    });
    this.save();
    return { ok: true, accepted: true, order: clone(result.order), payment: clone(result.payment), deduplicated: result.deduplicated };
  }

  updateOrderStatus(
    actor: PublicStaffUser,
    orderId: string,
    nextStatus: Order['status'],
  ): { ok: true; order: Order } | { ok: false; error: string } {
    const order = this.orders.find((o) => o.id === orderId);
    if (!order) return { ok: false, error: 'Commande introuvable.' };
    if (
      actor.role !== 'SUPERADMIN' &&
      !order.storeAllocations.some((alloc) => canAccessStore(actor, alloc.storeId))
    ) {
      return { ok: false, error: 'Boutique non autorisée pour cette commande.' };
    }
    if (order.status === 'refunded') {
      return { ok: false, error: 'Impossible de modifier une commande déjà remboursée.' };
    }
    const allowed: Order['status'][] = ['pending', 'confirmed', 'preparing', 'ready', 'completed', 'cancelled'];
    if (!allowed.includes(nextStatus)) {
      return { ok: false, error: 'Statut de commande invalide.' };
    }
    const transitions: Record<Exclude<Order['status'], 'refunded'>, Order['status'][]> = {
      pending: ['confirmed', 'cancelled'],
      confirmed: ['preparing', 'cancelled'],
      preparing: ['ready', 'cancelled'],
      ready: ['completed', 'cancelled'],
      completed: [],
      cancelled: [],
    };
    if (!transitions[order.status]?.includes(nextStatus)) {
      return { ok: false, error: `Transition non autorisée : ${order.status} → ${nextStatus}.` };
    }

    const transitionedAt = new Date().toISOString();
    order.status = nextStatus;
    order.operationalTimestamps ??= {};
    if (nextStatus === 'confirmed') order.operationalTimestamps.confirmedAt = transitionedAt;
    if (nextStatus === 'preparing') order.operationalTimestamps.preparingAt = transitionedAt;
    if (nextStatus === 'ready') order.operationalTimestamps.readyAt = transitionedAt;
    if (nextStatus === 'completed') order.operationalTimestamps.completedAt = transitionedAt;
    if (nextStatus === 'cancelled') order.operationalTimestamps.cancelledAt = transitionedAt;
    if (nextStatus === 'ready') this.createShipmentsForReadyOrder(order, actor, transitionedAt);
    for (const alloc of order.storeAllocations) {
      if (actor.role === 'SUPERADMIN' || canAccessStore(actor, alloc.storeId)) {
        alloc.status = nextStatus;
      }
    }

    if (nextStatus === 'completed' || (nextStatus === 'confirmed' && order.paymentStatus === 'paid')) {
      this.awardLoyaltyPointsForOrder(order, 'Achat validé');
    } else if (nextStatus === 'cancelled') {
      this.reverseLoyaltyPointsForOrder(order, 'Commande annulée');
    }

    const cli = this.findClientAccountForOrder(order);
    if (cli) {
      const labelMap: Record<Order['status'], string> = {
        pending: 'En attente de validation',
        confirmed: 'Confirmée',
        preparing: 'En préparation atelier',
        ready: 'Expédiée / Prête au retrait',
        completed: 'Livrée avec succès',
        cancelled: 'Annulée',
        refunded: 'Remboursée',
      };
      this.notifications.unshift({
        id: `notif-${crypto.randomUUID().slice(0, 8)}`,
        clientId: cli.id,
        title: `Suivi ${order.orderNumber} : ${labelMap[nextStatus]}`,
        message: `Votre commande ${order.orderNumber} est désormais à l’étape "${labelMap[nextStatus]}".`,
        type: 'order',
        read: false,
        createdAt: new Date().toISOString(),
      });
    }

    this.bumpVersion();
    this.addAudit({
      entityType: 'order',
      entityId: order.id,
      action: 'status.update',
      actorId: actor.id,
      actorName: actor.name,
      storeId: order.storeAllocations[0]?.storeId ?? null,
      summary: `Passage de ${order.orderNumber} au statut ${nextStatus}`,
    });
    this.save();
    return { ok: true, order: clone(order) };
  }

  setDeliveryZones(
    actor: PublicStaffUser,
    storeId: string,
    zones: DeliveryZone[],
  ): { ok: true; store: Store } | { ok: false; error: string } {
    const store = this.stores.find((candidate) => candidate.id === storeId);
    if (!store) return { ok: false, error: 'Boutique introuvable.' };
    if (actor.role !== 'SUPERADMIN' && !canAccessStore(actor, storeId)) return { ok: false, error: 'Boutique non autorisée.' };
    if (!Array.isArray(zones) || zones.length === 0 || zones.length > 50) return { ok: false, error: 'Entre 1 et 50 zones sont requises.' };
    const ids = new Set<string>();
    let normalized: DeliveryZone[];
    try {
      normalized = zones.map((zone) => {
        const id = String(zone.id ?? '').trim().slice(0, 80);
        const name = String(zone.name ?? '').trim().slice(0, 120);
        const city = String(zone.city ?? '').trim().slice(0, 100) || undefined;
        const region = String(zone.region ?? '').trim().slice(0, 100) || undefined;
        const serviceMinutes = Math.round(Number(zone.serviceMinutes));
        if (!id || !name || ids.has(id) || !Number.isFinite(serviceMinutes) || serviceMinutes < 1 || serviceMinutes > 7 * 24 * 60) {
          throw new Error('invalid-zone');
        }
        ids.add(id);
        return { id, name, city, region, serviceMinutes, active: zone.active !== false, fallback: Boolean(zone.fallback) };
      });
    } catch {
      return { ok: false, error: 'Zone de livraison invalide.' };
    }
    if (normalized.filter((zone) => zone.fallback).length > 1) return { ok: false, error: 'Une seule zone de repli est autorisée.' };
    store.deliveryZones = normalized;
    this.addAudit({ entityType: 'store', entityId: storeId, action: 'delivery_zones.updated', actorId: actor.id, actorName: actor.name, storeId, summary: `${normalized.length} zone(s) de livraison configurée(s)` });
    this.save();
    return { ok: true, store: clone(store) };
  }

  updateShipmentStatus(
    actor: PublicStaffUser,
    shipmentId: string,
    nextStatus: ShipmentStatus,
    details: { carrierName?: string; courierName?: string; note?: string; locationLabel?: string; carrierKey?: string; externalReference?: string; proof?: { type: 'otp' | 'signature' | 'photo'; reference: string } } = {},
  ): { ok: true; shipment: Shipment } | { ok: false; error: string } {
    const order = this.orders.find((candidate) => candidate.shipments?.some((shipment) => shipment.id === shipmentId));
    const shipment = order?.shipments?.find((candidate) => candidate.id === shipmentId);
    if (!order || !shipment) return { ok: false, error: 'Expédition introuvable.' };
    if (actor.role !== 'SUPERADMIN' && !canAccessStore(actor, shipment.storeId)) return { ok: false, error: 'Boutique non autorisée.' };
    const transitions: Record<ShipmentStatus, ShipmentStatus[]> = {
      ready_for_dispatch: ['handed_to_carrier', 'cancelled'],
      handed_to_carrier: ['in_transit', 'cancelled'],
      in_transit: ['delivered', 'delivery_failed'],
      delivery_failed: ['handed_to_carrier', 'cancelled'],
      delivered: [],
      cancelled: [],
    };
    if (!transitions[shipment.status].includes(nextStatus)) return { ok: false, error: `Transition transport non autorisée : ${shipment.status} → ${nextStatus}.` };
    if (nextStatus === 'delivered' && (!details.proof || !details.proof.reference.trim())) {
      return { ok: false, error: 'Une preuve de livraison est requise.' };
    }
    const now = new Date().toISOString();
    shipment.status = nextStatus;
    shipment.updatedAt = now;
    if (details.carrierName?.trim()) shipment.carrierName = details.carrierName.trim().slice(0, 120);
    if (details.carrierKey?.trim()) shipment.carrierKey = details.carrierKey.trim().slice(0, 40);
    if (details.externalReference?.trim()) shipment.externalReference = details.externalReference.trim().slice(0, 120);
    if (details.courierName?.trim()) shipment.courierName = details.courierName.trim().slice(0, 120);
    if (nextStatus === 'delivered' && details.proof) {
      shipment.deliveryProof = { type: details.proof.type, reference: details.proof.reference.trim().slice(0, 240), capturedAt: now, capturedById: actor.id };
    }
    shipment.events.push({ id: `shipment-event-${crypto.randomUUID().slice(0, 8)}`, status: nextStatus, occurredAt: now, actorId: actor.id, actorName: actor.name, note: details.note?.trim().slice(0, 500) || undefined, locationLabel: details.locationLabel?.trim().slice(0, 160) || undefined });
    this.addAudit({ entityType: 'shipment', entityId: shipment.id, action: `shipment.${nextStatus}`, actorId: actor.id, actorName: actor.name, storeId: shipment.storeId, summary: `Expédition ${shipment.trackingNumber} : ${nextStatus}` });
    this.save();
    return { ok: true, shipment: clone(shipment) };
  }

  listShipments(actor: PublicStaffUser, orderId?: string): Shipment[] {
    return this.orders
      .filter((order) => !orderId || order.id === orderId)
      .flatMap((order) => order.shipments ?? [])
      .filter((shipment) => actor.role === 'SUPERADMIN' || canAccessStore(actor, shipment.storeId))
      .map((shipment) => clone(shipment));
  }

  listShipmentSlaAlerts(
    actor: PublicStaffUser,
    now = new Date(),
  ): Array<{ shipmentId: string; orderId: string; trackingNumber: string; storeId: string; state: 'at_risk' | 'breached'; expectedDeliveryAt: string }> {
    return this.listShipments(actor)
      .filter((shipment) => shipment.expectedDeliveryAt && !['delivered', 'cancelled'].includes(shipment.status))
      .map((shipment) => {
        const remainingMs = new Date(shipment.expectedDeliveryAt!).getTime() - now.getTime();
        return { shipment, state: remainingMs < 0 ? 'breached' as const : 'at_risk' as const };
      })
      .filter(({ state, shipment }) => state === 'breached' || new Date(shipment.expectedDeliveryAt!).getTime() - now.getTime() <= 60 * 60_000)
      .map(({ shipment, state }) => ({ shipmentId: shipment.id, orderId: shipment.orderId, trackingNumber: shipment.trackingNumber, storeId: shipment.storeId, state, expectedDeliveryAt: shipment.expectedDeliveryAt! }));
  }

  private createShipmentsForReadyOrder(order: Order, actor: PublicStaffUser, createdAt: string): void {
    const existingStoreIds = new Set(order.shipments?.map((shipment) => shipment.storeId) ?? []);
    const shipments = order.shipments ?? [];
    for (const allocation of order.storeAllocations) {
      if (existingStoreIds.has(allocation.storeId)) continue;
      const store = this.stores.find((candidate) => candidate.id === allocation.storeId);
      const zone = this.resolveDeliveryZone(store, order.deliveryAddress);
      const event = { id: `shipment-event-${crypto.randomUUID().slice(0, 8)}`, status: 'ready_for_dispatch' as const, occurredAt: createdAt, actorId: actor.id, actorName: actor.name, note: 'Colis prêt à être remis au transporteur.' };
      shipments.push({
        id: `shipment-${crypto.randomUUID().slice(0, 8)}`,
        trackingNumber: `TB-${order.orderNumber.replace(/[^A-Z0-9]/gi, '').slice(-10)}-${allocation.storeId.slice(-4).toUpperCase()}`,
        orderId: order.id,
        storeId: allocation.storeId,
        storeName: allocation.storeName,
        zoneId: zone?.id,
        status: 'ready_for_dispatch',
        expectedDeliveryAt: zone ? new Date(new Date(createdAt).getTime() + zone.serviceMinutes * 60_000).toISOString() : undefined,
        createdAt,
        updatedAt: createdAt,
        events: [event],
      });
    }
    order.shipments = shipments;
  }

  private resolveDeliveryZone(store: Store | undefined, deliveryAddress: string): DeliveryZone | undefined {
    const zones = store?.deliveryZones?.filter((zone) => zone.active) ?? [];
    const address = normalizeSearchText(deliveryAddress);
    return zones.find((zone) => zone.city && address.includes(normalizeSearchText(zone.city))) ?? zones.find((zone) => zone.fallback);
  }

  listPosSessions(actor: PublicStaffUser): PosSession[] {
    return this.posSessions
      .filter((s) => actor.role === 'SUPERADMIN' || canAccessStore(actor, s.storeId))
      .map((s) => clone(s));
  }

  openPosSession(
    actor: PublicStaffUser,
    input: { storeId?: string; openingFloat?: number },
  ): { ok: true; session: PosSession } | { ok: false; error: string } {
    const storeId = (input.storeId ?? actor.storeIds[0] ?? '').trim();
    if (!storeId) return { ok: false, error: 'Boutique requise pour ouvrir une caisse.' };
    if (actor.role !== 'SUPERADMIN' && !canAccessStore(actor, storeId)) {
      return { ok: false, error: 'Boutique non autorisée pour ouvrir une caisse.' };
    }
    const alreadyOpen = this.posSessions.find((s) => s.storeId === storeId && s.status === 'open');
    if (alreadyOpen) {
      return { ok: false, error: 'Une session de caisse est déjà ouverte pour cette boutique.' };
    }
    const openingFloat = Math.max(0, Math.round(Number(input.openingFloat ?? 0)));
    const session: PosSession = {
      id: `pos-sess-${crypto.randomUUID().slice(0, 8)}`,
      storeId,
      cashierId: actor.id,
      cashierName: actor.name,
      openedAt: new Date().toISOString(),
      closedAt: null,
      openingFloat,
      closingFloat: null,
      salesCount: 0,
      totalCash: 0,
      totalCard: 0,
      totalMobileMoney: 0,
      totalCredit: 0,
      status: 'open',
    };
    this.posSessions.unshift(session);
    this.addAudit({
      entityType: 'pos',
      entityId: session.id,
      action: 'session.open',
      actorId: actor.id,
      actorName: actor.name,
      storeId,
      summary: `Ouverture session caisse (${openingFloat} Ar)`,
    });
    return { ok: true, session: clone(session) };
  }

  closePosSession(
    actor: PublicStaffUser,
    sessionId: string,
    closingFloat?: number,
  ): { ok: true; session: PosSession } | { ok: false; error: string } {
    const session = this.posSessions.find((s) => s.id === sessionId);
    if (!session) return { ok: false, error: 'Session de caisse introuvable.' };
    if (actor.role !== 'SUPERADMIN' && !canAccessStore(actor, session.storeId)) {
      return { ok: false, error: 'Accès boutique refusé.' };
    }
    if (session.status === 'closed') {
      return { ok: false, error: 'Cette session de caisse est déjà clôturée.' };
    }
    session.status = 'closed';
    session.closedAt = new Date().toISOString();
    session.closingFloat = Math.max(
      0,
      Math.round(Number(closingFloat ?? session.openingFloat + session.totalCash)),
    );
    this.addAudit({
      entityType: 'pos',
      entityId: session.id,
      action: 'session.close',
      actorId: actor.id,
      actorName: actor.name,
      storeId: session.storeId,
      summary: `Clôture session caisse (${session.closingFloat} Ar, ${session.salesCount} vente(s))`,
    });
    this.save();
    return { ok: true, session: clone(session) };
  }

  /**
   * POS sale: creates a pickup order and its payment in one atomic step, then
   * updates the open cash session totals. Deduplicated by idempotencyKey.
   */
  recordPosSale(
    actor: PublicStaffUser,
    input: {
      sessionId: string;
      idempotencyKey: string;
      paymentMethod: PaymentMethod;
      customerId?: string;
      customerName?: string;
      customerPhone?: string;
      items: { variantId: string; quantity: number }[];
    },
  ):
    | { ok: true; order: Order; payment: PaymentRecord; session: PosSession; deduplicated: boolean }
    | { ok: false; error: string } {
    const session = this.posSessions.find((s) => s.id === input.sessionId && s.status === 'open');
    if (!session) return { ok: false, error: 'Aucune session de caisse ouverte sélectionnée.' };
    if (actor.role !== 'SUPERADMIN' && !canAccessStore(actor, session.storeId)) {
      return { ok: false, error: 'Accès boutique refusé.' };
    }

    const idempotencyKey = String(input.idempotencyKey ?? crypto.randomUUID()).trim().slice(0, 120);
    const orderRes = this.createOrder({
      idempotencyKey,
      customerId: input.customerId ? String(input.customerId).trim().slice(0, 80) : undefined,
      customerName: String(input.customerName ?? 'Client Comptoir').trim().slice(0, 140) || 'Client Comptoir',
      customerPhone: String(input.customerPhone ?? '').trim().slice(0, 50),
      deliveryMethod: 'pickup',
      deliveryAddress: 'Comptoir boutique',
      source: 'pos',
      items: Array.isArray(input.items)
        ? input.items.map((i) => ({ variantId: String(i?.variantId ?? '').trim(), quantity: Math.trunc(Number(i?.quantity ?? 0)) }))
        : [],
    });
    if (!orderRes.ok) return { ok: false, error: orderRes.error };

    const method: PaymentMethod =
      input.paymentMethod === 'cash' || input.paymentMethod === 'card' || input.paymentMethod === 'credit' || input.paymentMethod === 'mobile_money'
        ? input.paymentMethod
        : 'cash';
    const payRes = this.confirmPayment({
      orderId: orderRes.order.id,
      idempotencyKey: `pay-${idempotencyKey}`,
      method,
      amount: orderRes.order.totalAmount,
      reference: `POS-${orderRes.order.orderNumber}`,
    });
    if (!payRes.ok) return { ok: false, error: payRes.error };

    if (!orderRes.deduplicated) {
      session.salesCount += 1;
      if (method === 'cash') session.totalCash += orderRes.order.totalAmount;
      else if (method === 'card') session.totalCard += orderRes.order.totalAmount;
      else if (method === 'mobile_money') session.totalMobileMoney += orderRes.order.totalAmount;
      else if (method === 'credit') session.totalCredit += orderRes.order.totalAmount;

      this.addAudit({
        entityType: 'pos',
        entityId: orderRes.order.id,
        action: 'sale',
        actorId: actor.id,
        actorName: actor.name,
        storeId: session.storeId,
        summary: `Vente POS ${orderRes.order.orderNumber} (${orderRes.order.totalAmount} Ar, ${method})`,
      });
      this.save();
    }

    return {
      ok: true,
      order: payRes.order,
      payment: payRes.payment,
      session: clone(session),
      deduplicated: orderRes.deduplicated,
    };
  }

  listPaymentDestinations(actor: PublicStaffUser, storeId?: string): PaymentDestination[] {
    return this.paymentDestinations
      .filter((d) => actor.role === 'SUPERADMIN' || canAccessStore(actor, d.storeId))
      .filter((d) => !storeId || d.storeId === storeId)
      .map((d) => clone(d));
  }

  upsertPaymentDestination(
    actor: PublicStaffUser,
    input: {
      id?: string;
      storeId: string;
      method: PaymentMethod;
      label: string;
      accountIdentifier: string;
      accountHolderName?: string;
      provider?: string;
      active?: boolean;
    },
  ): { ok: true; destination: PaymentDestination } | { ok: false; error: string } {
    const storeId = String(input.storeId ?? '').trim();
    if (!storeId) return { ok: false, error: 'Boutique requise.' };
    if (actor.role !== 'SUPERADMIN' && !canAccessStore(actor, storeId)) {
      return { ok: false, error: 'Boutique non autorisée pour configurer les paiements.' };
    }
    const accountIdentifier = String(input.accountIdentifier ?? '').trim().slice(0, 80);
    if (!accountIdentifier) {
      return { ok: false, error: 'Identifiant de destination (numéro / compte) requis.' };
    }
    const method: PaymentMethod =
      input.method === 'cash' || input.method === 'card' || input.method === 'credit' || input.method === 'mobile_money'
        ? input.method
        : 'mobile_money';
    const label = String(input.label ?? '').trim().slice(0, 120) || `${method} · ${storeId}`;
    const now = new Date().toISOString();

    if (input.id) {
      const existing = this.paymentDestinations.find((d) => d.id === input.id);
      if (!existing) return { ok: false, error: 'Destination de paiement introuvable.' };
      if (actor.role !== 'SUPERADMIN' && !canAccessStore(actor, existing.storeId)) {
        return { ok: false, error: 'Boutique non autorisée.' };
      }
      existing.storeId = storeId;
      existing.method = method;
      existing.label = label;
      existing.accountIdentifier = accountIdentifier;
      existing.accountHolderName = input.accountHolderName ? String(input.accountHolderName).trim().slice(0, 120) : undefined;
      existing.provider = input.provider ? String(input.provider).trim().slice(0, 80) : undefined;
      existing.active = input.active !== undefined ? Boolean(input.active) : existing.active;
      existing.updatedAt = now;
      this.addAudit({
        entityType: 'payment',
        entityId: existing.id,
        action: 'update',
        actorId: actor.id,
        actorName: actor.name,
        storeId,
        summary: `Mise à jour destination paiement ${existing.label}`,
      });
      this.save();
      return { ok: true, destination: clone(existing) };
    }

    const destination: PaymentDestination = {
      id: `paydest-${crypto.randomUUID().slice(0, 8)}`,
      storeId,
      method,
      label,
      accountIdentifier,
      accountHolderName: input.accountHolderName ? String(input.accountHolderName).trim().slice(0, 120) : undefined,
      provider: input.provider ? String(input.provider).trim().slice(0, 80) : undefined,
      active: input.active !== undefined ? Boolean(input.active) : true,
      createdAt: now,
      updatedAt: now,
    };
    this.paymentDestinations.unshift(destination);
    this.addAudit({
      entityType: 'payment',
      entityId: destination.id,
      action: 'create',
      actorId: actor.id,
      actorName: actor.name,
      storeId,
      summary: `Création destination paiement ${destination.label}`,
    });
    this.save();
    return { ok: true, destination: clone(destination) };
  }

  deactivatePaymentDestination(actor: PublicStaffUser, id: string): { ok: true; destination: PaymentDestination } | { ok: false; error: string } {
    const existing = this.paymentDestinations.find((d) => d.id === id);
    if (!existing) return { ok: false, error: 'Destination de paiement introuvable.' };
    if (actor.role !== 'SUPERADMIN' && !canAccessStore(actor, existing.storeId)) {
      return { ok: false, error: 'Boutique non autorisée.' };
    }
    existing.active = false;
    existing.updatedAt = new Date().toISOString();
    this.addAudit({
      entityType: 'payment',
      entityId: existing.id,
      action: 'deactivate',
      actorId: actor.id,
      actorName: actor.name,
      storeId: existing.storeId,
      summary: `Désactivation destination paiement ${existing.label}`,
    });
    this.save();
    return { ok: true, destination: clone(existing) };
  }

  // --- Private staff messaging (superadmin ↔ store admins, 1:1, persisted) ---

  /** Returns the staff user directory the actor may message. */
  listMessagingContacts(actor: PublicStaffUser): PublicStaffUser[] {
    if (actor.role === 'SUPERADMIN') {
      // Superadmin can message any active store staff (ADMIN/MANAGER/CASHIER), not other superadmins.
      return this.staffUsers
        .filter((u) => u.active && u.id !== actor.id && u.role !== 'SUPERADMIN')
        .map((u) => sanitizeUser(u));
    }
    // Store staff can message the superadmin(s) and their own store peers.
    return this.staffUsers
      .filter((u) => {
        if (!u.active || u.id === actor.id) return false;
        if (u.role === 'SUPERADMIN') return true;
        return u.storeIds.some((sid) => actor.storeIds.includes(sid));
      })
      .map((u) => sanitizeUser(u));
  }

  /** Conversation thread between the actor and the other participant (chronological). */
  getStaffConversation(actor: PublicStaffUser, otherUserId: string): StaffMessage[] {
    const other = this.staffUsers.find((u) => u.id === otherUserId);
    if (!other) return [];
    // Access control: superadmin ↔ anyone, otherwise must share a store.
    if (actor.role !== 'SUPERADMIN' && other.role !== 'SUPERADMIN') {
      if (!other.storeIds.some((sid) => actor.storeIds.includes(sid))) return [];
    }
    return this.staffMessages
      .filter(
        (m) =>
          (m.senderId === actor.id && m.recipientId === otherUserId) ||
          (m.recipientId === actor.id && m.senderId === otherUserId),
      )
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .map((m) => clone(m));
  }

  sendStaffMessage(
    actor: PublicStaffUser,
    input: {
      recipientId: string;
      body: string;
      clientMessageId?: string;
      attachment?: StaffAttachment;
    },
  ): { ok: true; message: StaffMessage } | { ok: false; error: string } {
    const body = String(input.body ?? '').trim().slice(0, 2000);
    const attachment = input.attachment;
    if (!body && !attachment) return { ok: false, error: 'Message vide.' };
    const recipient = this.staffUsers.find((u) => u.id === input.recipientId && u.active);
    if (!recipient) return { ok: false, error: 'Destinataire introuvable.' };
    if (recipient.id === actor.id) return { ok: false, error: 'Destinataire invalide.' };
    // Access control mirrors getStaffConversation.
    if (actor.role !== 'SUPERADMIN' && recipient.role !== 'SUPERADMIN') {
      if (!recipient.storeIds.some((sid) => actor.storeIds.includes(sid))) {
        return { ok: false, error: 'Destinataire non autorisé.' };
      }
    }
    // Idempotency on clientMessageId.
    if (input.clientMessageId) {
      const existing = this.staffMessages.find(
        (m) => m.senderId === actor.id && m.clientMessageId === input.clientMessageId,
      );
      if (existing) return { ok: true, message: clone(existing) };
    }
    const message: StaffMessage = {
      id: `msg-${crypto.randomUUID().slice(0, 8)}`,
      senderId: actor.id,
      senderName: actor.name,
      senderRole: actor.role,
      recipientId: recipient.id,
      recipientName: recipient.name,
      recipientRole: recipient.role,
      body,
      createdAt: new Date().toISOString(),
      readAt: null,
      attachment: attachment
        ? {
            id: String(attachment.id),
            name: String(attachment.name).slice(0, 200),
            type: String(attachment.type).slice(0, 120),
            size: Number(attachment.size) || 0,
            url: String(attachment.url),
          }
        : undefined,
      clientMessageId: input.clientMessageId?.slice(0, 80) || undefined,
    };
    this.staffMessages.push(message);
    if (this.staffMessages.length > 2000) this.staffMessages.splice(0, this.staffMessages.length - 2000);
    this.save();
    return { ok: true, message: clone(message) };
  }

  markStaffConversationRead(actor: PublicStaffUser, otherUserId: string): number {
    let count = 0;
    const now = new Date().toISOString();
    for (const m of this.staffMessages) {
      if (m.recipientId === actor.id && m.senderId === otherUserId && !m.readAt) {
        m.readAt = now;
        count += 1;
      }
    }
    if (count > 0) this.save();
    return count;
  }

  /** Returns the latest message timestamp the actor is aware of, for polling. */
  getStaffMessagesSnapshot(actor: PublicStaffUser): { messages: StaffMessage[]; latestAt: string | null } {
    const visible = this.staffMessages.filter(
      (m) => m.senderId === actor.id || m.recipientId === actor.id,
    );
    let latestAt: string | null = null;
    for (const m of visible) {
      if (!latestAt || m.createdAt > latestAt) latestAt = m.createdAt;
    }
    return { messages: visible.map((m) => clone(m)), latestAt };
  }

  canStaffAccessAttachment(staffUserId: string, attachmentId: string): boolean {
    if (!staffUserId || !attachmentId) return false;
    if (this.staffMessages.some((message) =>
      message.attachment?.id === attachmentId &&
      (message.senderId === staffUserId || message.recipientId === staffUserId),
    )) return true;

    return this.messengerMessages.some((message) => {
      if (message.attachment?.id !== attachmentId) return false;
      const conversation = this.messengerConversations.find((item) => item.id === message.conversationId);
      return conversation?.participants.some((participant) => participant.type === 'staff' && participant.id === staffUserId) ?? false;
    });
  }

  // --- Push subscriptions (Web Push for new message notifications) ---

  /** Returns the push subscriptions held by the actor. */
  listPushSubscriptions(actor: PublicStaffUser): PushSubscription[] {
    return this.pushSubscriptions
      .filter((s) => s.staffUserId === actor.id)
      .map((s) => clone(s));
  }

  /** Subscribes the actor to push notifications (upsert by endpoint). */
  subscribePush(
    actor: PublicStaffUser,
    input: { endpoint: string; p256dh: string; auth: string },
  ): { ok: true; subscription: PushSubscription } | { ok: false; error: string } {
    const endpoint = String(input.endpoint ?? '').trim();
    const p256dh = String(input.p256dh ?? '').trim();
    const auth = String(input.auth ?? '').trim();
    if (!endpoint || !p256dh || !auth) {
      return { ok: false, error: 'Abonnement push incomplet.' };
    }
    const now = new Date().toISOString();
    const existing = this.pushSubscriptions.find(
      (s) => s.staffUserId === actor.id && s.endpoint === endpoint,
    );
    if (existing) {
      existing.p256dh = p256dh;
      existing.auth = auth;
      this.save();
      return { ok: true, subscription: clone(existing) };
    }
    const subscription: PushSubscription = {
      id: `push-${crypto.randomUUID().slice(0, 8)}`,
      staffUserId: actor.id,
      endpoint,
      p256dh,
      auth,
      createdAt: now,
    };
    this.pushSubscriptions.push(subscription);
    if (this.pushSubscriptions.length > 500) this.pushSubscriptions.splice(0, this.pushSubscriptions.length - 500);
    this.save();
    return { ok: true, subscription: clone(subscription) };
  }

  /** Removes a push subscription of the actor by endpoint. */
  unsubscribePush(actor: PublicStaffUser, endpoint: string): { ok: true } | { ok: false; error: string } {
    const idx = this.pushSubscriptions.findIndex(
      (s) => s.staffUserId === actor.id && s.endpoint === endpoint,
    );
    if (idx === -1) return { ok: false, error: 'Abonnement introuvable.' };
    this.pushSubscriptions.splice(idx, 1);
    this.save();
    return { ok: true };
  }

  /** Removes any push subscription matching the endpoint (used to clean expired pushes). */
  removePushSubscriptionByEndpoint(endpoint: string): void {
    const idx = this.pushSubscriptions.findIndex((s) => s.endpoint === endpoint);
    if (idx !== -1) {
      this.pushSubscriptions.splice(idx, 1);
      this.save();
    }
  }

  /** Internal: all push subscriptions for a staff user id (used to dispatch pushes). */
  getPushSubscriptionsForUser(staffUserId: string): PushSubscription[] {
    return this.pushSubscriptions
      .filter((s) => s.staffUserId === staffUserId)
      .map((s) => clone(s));
  }

  // =========================================================================
  // MESSENGER (ADMIN↔SUPERADMIN, ADMIN↔employés, ADMIN↔clients)
  // =========================================================================

  private messengerParticipant(type: MessengerParticipant['type'], id: string): MessengerParticipant | null {
    if (type === 'staff') {
      const u = this.staffUsers.find((x) => x.id === id);
      return u ? { type: 'staff', id: u.id, name: u.name, role: u.role } : null;
    }
    const c = this.clientAccounts.find((x) => x.id === id || x.customerId === id);
    return c ? { type: 'client', id: c.id, name: c.name } : null;
  }

  /** Returns sanitized client accounts reachable by the actor in Messenger (scoped per store for non-superadmins). */
  listMessengerClientContacts(actor: PublicStaffUser): Array<{
    id: string;
    customerId: string;
    name: string;
    email: string;
    phone: string;
  }> {
    const canSeeAll = actor.role === 'SUPERADMIN';
    const allowedStoreIds = new Set(actor.storeIds);
    const customerStoreIds = new Map<string, string[]>();
    for (const cust of this.customers) {
      customerStoreIds.set(cust.id, cust.storeIds ?? []);
    }
    const orderCustomerIds = new Set<string>();
    if (!canSeeAll) {
      for (const order of this.orders) {
        if (order.customerId && order.items.some((item) => allowedStoreIds.has(item.storeId))) {
          orderCustomerIds.add(order.customerId);
        }
      }
    }
    const conversationClientIds = new Set<string>();
    if (!canSeeAll) {
      for (const conv of this.messengerConversations) {
        if (this.isMessengerParticipant(conv, 'staff', actor.id)) {
          for (const p of conv.participants) {
            if (p.type === 'client') conversationClientIds.add(p.id);
          }
        }
      }
    }

    return this.clientAccounts
      .filter((account) => {
        if (canSeeAll) return true;
        if (conversationClientIds.has(account.id)) return true;
        if (orderCustomerIds.has(account.customerId)) return true;
        const cStores = customerStoreIds.get(account.customerId) ?? [];
        return cStores.some((sid) => allowedStoreIds.has(sid));
      })
      .map((account) => ({
        id: account.id,
        customerId: account.customerId,
        name: account.name,
        email: account.email,
        phone: account.phone,
      }));
  }

  private isMessengerParticipant(conv: MessengerConversation, type: MessengerParticipant['type'], id: string): boolean {
    return conv.participants.some((p) => p.type === type && p.id === id);
  }

  listMessengerConversationsForStaff(actor: PublicStaffUser): Array<MessengerConversation & { unreadCount: number }> {
    return this.messengerConversations
      .filter((c) => this.isMessengerParticipant(c, 'staff', actor.id))
      .sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt))
      .map((c) => ({ ...clone(c), unreadCount: this.countUnread(c, 'staff', actor.id) }));
  }

  listMessengerConversationsForClient(clientId: string): Array<MessengerConversation & { unreadCount: number }> {
    return this.messengerConversations
      .filter((c) => this.isMessengerParticipant(c, 'client', clientId))
      .sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt))
      .map((c) => ({ ...clone(c), unreadCount: this.countUnread(c, 'client', clientId) }));
  }

  private countUnread(conv: MessengerConversation, type: MessengerParticipant['type'], id: string): number {
    return this.messengerMessages.filter(
      (m) => m.conversationId === conv.id && m.senderType !== type && m.readAt === null && this.isMessengerParticipant(conv, type, id),
    ).length;
  }

  getMessengerMessages(
    actor: { type: MessengerParticipant['type']; id: string },
    conversationId: string,
  ): { ok: true; conversation: MessengerConversation; messages: MessengerMessage[] } | { ok: false; error: string } {
    const conv = this.messengerConversations.find((c) => c.id === conversationId);
    if (!conv) return { ok: false, error: 'Conversation introuvable.' };
    if (!this.isMessengerParticipant(conv, actor.type, actor.id)) {
      return { ok: false, error: 'Accès refusé à cette conversation.' };
    }
    const messages = this.messengerMessages
      .filter((m) => m.conversationId === conversationId)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .map((m) => clone(m));
    return { ok: true, conversation: clone(conv), messages };
  }

  createMessengerConversation(
    actor: { type: MessengerParticipant['type']; id: string },
    input: { kind: MessengerKind; participantType: MessengerParticipant['type']; participantId: string; subject?: string; storeId?: string },
  ): { ok: true; conversation: MessengerConversation } | { ok: false; error: string } {
    const actorStaff = actor.type === 'staff' ? this.staffUsers.find((u) => u.id === actor.id) : undefined;
    if (actor.type === 'staff' && !actorStaff) return { ok: false, error: 'Acteur introuvable.' };
    const other = this.messengerParticipant(input.participantType, input.participantId);
    if (!other) return { ok: false, error: 'Participant introuvable.' };
    if (other.type === actor.type && other.id === actor.id) return { ok: false, error: 'Participant invalide.' };

    // Règle : jamais d'ADMIN↔ADMIN.
    if (actorStaff?.role === 'ADMIN' && other.type === 'staff' && other.role === 'ADMIN') {
      return { ok: false, error: 'Les administrateurs ne peuvent pas discuter entre eux.' };
    }

    // Un client ne peut initier qu'une réclamation (ADMIN_CLIENT) vers un admin.
    if (actor.type === 'client') {
      if (input.kind !== 'ADMIN_CLIENT') {
        return { ok: false, error: 'Action non autorisée.' };
      }
      if (other.type !== 'staff' || (other.role !== 'ADMIN' && other.role !== 'SUPERADMIN')) {
        return { ok: false, error: 'Aucun administrateur disponible.' };
      }
    }

    if (input.kind === 'ADMIN_SUPERADMIN') {
      if (actor.type !== 'staff' || other.type !== 'staff') {
        return { ok: false, error: 'Conversation réservée au personnel.' };
      }
      const isSuper = (r?: string) => r === 'SUPERADMIN';
      if (!((isSuper(actorStaff?.role) && other.role === 'ADMIN') || (actorStaff?.role === 'ADMIN' && isSuper(other.role)))) {
        return { ok: false, error: 'Cette conversation doit relier un Admin et un Superadmin.' };
      }
    } else if (input.kind === 'ADMIN_STAFF') {
      if (other.type !== 'staff' || other.role === 'ADMIN' || other.role === 'SUPERADMIN') {
        return { ok: false, error: 'Le participant doit être un employé (non-admin).' };
      }
      if (actorStaff && actorStaff.role !== 'SUPERADMIN' && !other.id) {
        return { ok: false, error: 'Accès refusé.' };
      }
      const otherStaff = this.staffUsers.find((u) => u.id === other.id);
      if (actorStaff && actorStaff.role !== 'SUPERADMIN' && otherStaff && !otherStaff.storeIds.some((sid) => actorStaff.storeIds.includes(sid))) {
        return { ok: false, error: 'Employé hors de votre boutique.' };
      }
    } else if (input.kind === 'ADMIN_CLIENT') {
      if (actor.type === 'client') {
        // other already validated as admin above.
      } else if (other.type !== 'client') {
        return { ok: false, error: 'Le participant doit être un client.' };
      }
    }

    const participants: MessengerParticipant[] = [
      { type: actor.type, id: actor.id, name: actorStaff?.name ?? this.clientAccounts.find((c) => c.id === actor.id)?.name ?? 'Utilisateur', role: actorStaff?.role },
      other,
    ];
    const now = new Date().toISOString();
    const conv: MessengerConversation = {
      id: `conv-${crypto.randomUUID().slice(0, 10)}`,
      kind: input.kind,
      subject: (input.subject ?? '').trim().slice(0, 160) || 'Nouvelle conversation',
      storeId: input.storeId,
      participants,
      createdByType: actor.type,
      createdById: actor.id,
      createdAt: now,
      updatedAt: now,
      lastMessageAt: now,
      lastMessagePreview: '',
    };
    this.messengerConversations.push(conv);
    this.save();
    return { ok: true, conversation: clone(conv) };
  }

  postMessengerMessage(
    actor: { type: MessengerParticipant['type']; id: string },
    conversationId: string,
    input: { body: string; clientMessageId?: string; attachment?: MessengerAttachment },
  ): { ok: true; message: MessengerMessage } | { ok: false; error: string } {
    const conv = this.messengerConversations.find((c) => c.id === conversationId);
    if (!conv) return { ok: false, error: 'Conversation introuvable.' };
    if (!this.isMessengerParticipant(conv, actor.type, actor.id)) {
      return { ok: false, error: 'Accès refusé à cette conversation.' };
    }
    const body = String(input.body ?? '').trim().slice(0, 4000);
    if (!body && !input.attachment) return { ok: false, error: 'Message vide.' };
    if (input.clientMessageId) {
      const existing = this.messengerMessages.find(
        (m) => m.conversationId === conversationId && m.senderId === actor.id && m.clientMessageId === input.clientMessageId,
      );
      if (existing) return { ok: true, message: clone(existing) };
    }
    const sender = this.messengerParticipant(actor.type, actor.id);
    const now = new Date().toISOString();
    const message: MessengerMessage = {
      id: `mmsg-${crypto.randomUUID().slice(0, 10)}`,
      conversationId,
      senderType: actor.type,
      senderId: actor.id,
      senderName: sender?.name ?? 'Utilisateur',
      body,
      attachment: input.attachment,
      createdAt: now,
      readAt: null,
      clientMessageId: input.clientMessageId?.slice(0, 80) || undefined,
    };
    this.messengerMessages.push(message);
    if (this.messengerMessages.length > 5000) this.messengerMessages.splice(0, this.messengerMessages.length - 5000);
    conv.lastMessageAt = now;
    conv.updatedAt = now;
    conv.lastMessagePreview = body.slice(0, 120) || (input.attachment ? '📎 Pièce jointe' : '');
    // Notifications push pour les autres participants.
    for (const p of conv.participants) {
      if (p.type === actor.type && p.id === actor.id) continue;
      this.messengerNotifications.unshift({
        id: `mnotif-${crypto.randomUUID().slice(0, 10)}`,
        userId: p.id,
        userType: p.type,
        conversationId,
        messageId: message.id,
        fromName: message.senderName,
        preview: conv.lastMessagePreview,
        createdAt: now,
        read: false,
      });
      // Déclenchement push (stockage des abonnements pour dispatch externe).
      if (p.type === 'staff') this.getPushSubscriptionsForUser(p.id);
    }
    if (this.messengerNotifications.length > 1000) this.messengerNotifications.length = 1000;
    this.save();
    return { ok: true, message: clone(message) };
  }

  markMessengerConversationRead(actor: { type: MessengerParticipant['type']; id: string }, conversationId: string): number {
    const conv = this.messengerConversations.find((c) => c.id === conversationId);
    if (!conv || !this.isMessengerParticipant(conv, actor.type, actor.id)) return 0;
    const now = new Date().toISOString();
    let count = 0;
    for (const m of this.messengerMessages) {
      if (m.conversationId === conversationId && m.senderType !== actor.type && !m.readAt) {
        m.readAt = now;
        count += 1;
      }
    }
    for (const n of this.messengerNotifications) {
      if (n.userId === actor.id && n.userType === actor.type && !n.read) n.read = true;
    }
    if (count > 0) this.save();
    return count;
  }

  listMessengerNotifications(actor: { type: MessengerParticipant['type']; id: string }): MessengerNotification[] {
    return this.messengerNotifications
      .filter((n) => n.userId === actor.id && n.userType === actor.type)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 50)
      .map((n) => clone(n));
  }

  unreadMessengerCount(actor: { type: MessengerParticipant['type']; id: string }): number {
    return this.messengerNotifications.filter((n) => n.userId === actor.id && n.userType === actor.type && !n.read).length;
  }

  // =========================================================================
  // M01 — Superadmin & boutiques (administration centrale)
  // =========================================================================

  // M01/M03 — Auto-service boutique (infos + moyens de paiement)
  updateStoreInfo(
    actor: PublicStaffUser,
    storeId: string,
    patch: {
      name?: string;
      specialty?: string;
      city?: string;
      phone?: string;
      address?: string;
      openingHours?: string;
      description?: string;
    },
  ): { ok: true; store: Store } | { ok: false; error: string } {
    const store = this.stores.find((s) => s.id === storeId);
    if (!store) return { ok: false, error: 'Boutique introuvable.' };
    if (actor.role !== 'SUPERADMIN' && !actor.storeIds.includes(storeId)) return { ok: false, error: 'Accès refusé.' };
    if (patch.name !== undefined) store.name = String(patch.name).trim().slice(0, 180) || store.name;
    if (patch.specialty !== undefined) store.specialty = String(patch.specialty).trim().slice(0, 160);
    if (patch.city !== undefined) store.city = String(patch.city).trim().slice(0, 120) || store.city;
    if (patch.phone !== undefined) store.phone = String(patch.phone).trim().slice(0, 40) || undefined;
    if (patch.address !== undefined) store.address = String(patch.address).trim().slice(0, 240) || undefined;
    if (patch.openingHours !== undefined) store.openingHours = String(patch.openingHours).trim().slice(0, 240) || undefined;
    if (patch.description !== undefined) store.description = String(patch.description).trim().slice(0, 2000);
    this.addAudit({ entityType: 'store', entityId: store.id, action: 'boutique.info.updated', actorId: actor.id, actorName: actor.name, storeId: store.id, summary: `Mise à jour infos boutique ${store.name}` });
    this.save();
    return { ok: true, store: clone(store) };
  }

  listPaymentMethods(storeId: string): PaymentDestination[] {
    return this.paymentDestinations.filter((d) => d.storeId === storeId).map((d) => clone(d));
  }

  upsertPaymentMethod(actor: PublicStaffUser, storeId: string, input: { method: PaymentMethod; accountIdentifier: string; label?: string; accountHolderName?: string; active?: boolean }): { ok: true; method: PaymentDestination } | { ok: false; error: string } {
    if (actor.role !== 'SUPERADMIN' && !actor.storeIds.includes(storeId)) return { ok: false, error: 'Accès refusé.' };
    if (!input.accountIdentifier?.trim()) return { ok: false, error: 'Numéro/compte requis.' };
    let dest = this.paymentDestinations.find((d) => d.storeId === storeId && d.method === input.method);
    const now = new Date().toISOString();
    if (dest) {
      dest.accountIdentifier = input.accountIdentifier.trim().slice(0, 80);
      dest.label = input.label?.slice(0, 80) || dest.label;
      dest.accountHolderName = input.accountHolderName?.slice(0, 120) || dest.accountHolderName;
      dest.active = input.active !== false;
      dest.updatedAt = now;
    } else {
      dest = {
        id: `pd-${crypto.randomUUID().slice(0, 8)}`,
        storeId,
        method: input.method,
        label: input.label?.slice(0, 80) || input.method,
        accountIdentifier: input.accountIdentifier.trim().slice(0, 80),
        accountHolderName: input.accountHolderName?.slice(0, 120),
        active: input.active !== false,
        createdAt: now,
        updatedAt: now,
      };
      this.paymentDestinations.push(dest);
    }
    this.addAudit({ entityType: 'store', entityId: storeId, action: 'boutique.payment_method.updated', actorId: actor.id, actorName: actor.name, storeId, summary: `Moyen de paiement ${input.method} mis à jour` });
    this.save();
    return { ok: true, method: clone(dest) };
  }

  deletePaymentMethod(actor: PublicStaffUser, storeId: string, method: string): { ok: true } | { ok: false; error: string } {
    if (actor.role !== 'SUPERADMIN' && !actor.storeIds.includes(storeId)) return { ok: false, error: 'Accès refusé.' };
    this.paymentDestinations = this.paymentDestinations.filter((d) => !(d.storeId === storeId && d.method === method));
    this.save();
    return { ok: true };
  }

  listPublicStores(): Store[] {
    return this.stores
      .filter((s) => s.published !== false && s.status === 'active' && (s.lifecycle ?? 'ACTIVE') === 'ACTIVE')
      .map((s) => clone(s));
  }

  listBoutiques(filter?: { search?: string; lifecycle?: string; organizationId?: string }): Store[] {
    let list = this.stores.slice();
    if (filter?.organizationId) list = list.filter((s) => s.organizationId === filter.organizationId);
    if (filter?.lifecycle) list = list.filter((s) => (s.lifecycle ?? (s.status === 'active' ? 'ACTIVE' : 'BROUILLON')) === filter.lifecycle);
    if (filter?.search) {
      const q = filter.search.toLowerCase();
      list = list.filter((s) => s.name.toLowerCase().includes(q) || (s.code ?? '').toLowerCase().includes(q) || s.city.toLowerCase().includes(q));
    }
    return list.map((s) => clone(s));
  }

  getBoutique(id: string): Store | undefined {
    const s = this.stores.find((x) => x.id === id);
    return s ? clone(s) : undefined;
  }

  createBoutique(
    actor: PublicStaffUser,
    input: {
      name: string;
      code?: string;
      slug?: string;
      organizationId?: string;
      city?: string;
      address?: string;
      adminName: unknown;
      adminEmail: unknown;
      adminPassword: unknown;
    },
  ): { ok: true; store: Store } | { ok: false; error: string } {
    if (actor.role !== 'SUPERADMIN') return { ok: false, error: 'Réservé au superadmin.' };
    const name = String(input.name ?? '').trim().slice(0, 180);
    if (!name) return { ok: false, error: 'Nom requis.' };
    const adminName = String(input.adminName ?? '').replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, 120);
    if (!adminName) return { ok: false, error: 'Nom de l’administrateur initial requis.' };
    const adminEmail = String(input.adminEmail ?? '').trim().toLowerCase().slice(0, 160);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adminEmail)) {
      return { ok: false, error: 'Adresse e-mail de l’administrateur invalide.' };
    }
    if (this.staffUsers.some((user) => user.email.toLowerCase() === adminEmail)) {
      return { ok: false, error: 'Cet e-mail est déjà utilisé par un autre compte.' };
    }
    const adminPassword = String(input.adminPassword ?? '');
    const passwordCheck = validatePasswordStrength(adminPassword);
    if (!passwordCheck.ok) return passwordCheck;
    const code = (input.code?.trim().toUpperCase() || `BTQ-${crypto.randomUUID().slice(0, 6).toUpperCase()}`).slice(0, 40);
    if (this.stores.some((s) => s.code?.toUpperCase() === code)) return { ok: false, error: 'Code déjà utilisé.' };
    const baseSlug = (input.slug?.trim() || name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')).slice(0, 180);
    let slug = baseSlug || `boutique-${crypto.randomUUID().slice(0, 6)}`;
    if (this.stores.some((s) => s.slug === slug)) slug = `${slug}-${crypto.randomUUID().slice(0, 4)}`;
    if (input.organizationId && !this.exploitants.some((e) => e.id === input.organizationId)) {
      return { ok: false, error: 'Exploitant introuvable.' };
    }
    const now = new Date().toISOString();
    const store: Store = {
      id: `store-${crypto.randomUUID().slice(0, 8)}`,
      slug,
      name,
      city: String(input.city ?? '').trim().slice(0, 120) || 'Antananarivo',
      specialty: '',
      description: '',
      status: 'inactive',
      image: this.stores[0]?.image || STORE_IMAGES.technova,
      subscriptionPlan: 'essentiel',
      published: false,
      address: input.address ? String(input.address).slice(0, 240) : undefined,
      organizationId: input.organizationId,
      code,
      lifecycle: 'BROUILLON',
      createdAt: now,
    };
    const admin: StaffUser = {
      id: `usr-${crypto.randomUUID().slice(0, 8)}`,
      name: adminName,
      email: adminEmail,
      role: 'ADMIN',
      storeIds: [store.id],
      permissions: ROLE_PERMISSIONS.ADMIN,
      active: true,
      passwordHash: hashPassword(adminPassword),
    };
    const membership: Membership = {
      id: `mem-${crypto.randomUUID().slice(0, 8)}`,
      userId: admin.id,
      organizationId: store.organizationId ?? '',
      boutiqueId: store.id,
      role: 'ADMIN',
      status: 'ACTIVE',
      createdAt: now,
      updatedAt: now,
    };
    const planCatalog = getSubscriptionPlanCatalog(store.subscriptionPlan);
    this.stores.push(store);
    this.staffUsers.push(admin);
    this.memberships.push(membership);
    this.subscriptions.push({
      id: `sub-${crypto.randomUUID().slice(0, 8)}`,
      storeId: store.id,
      storeName: store.name,
      plan: store.subscriptionPlan,
      monthlyFee: planCatalog?.monthlyFee ?? 0,
      annualFee: planCatalog?.annualFee ?? 0,
      status: 'active',
      renewalDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
      quotaUsers: planCatalog?.quotaUsers ?? 1,
      quotaProducts: planCatalog?.quotaProducts ?? null,
      quotaSales: planCatalog?.quotaSales ?? null,
      createdAt: now,
      updatedAt: now,
    });
    this.addAudit({
      entityType: 'store',
      entityId: store.id,
      action: 'boutique.created',
      actorId: actor.id,
      actorName: actor.name,
      storeId: store.id,
      summary: `Création boutique ${store.name} (${code})`,
    });
    this.addAudit({
      entityType: 'user',
      entityId: admin.id,
      action: 'boutique.admin_created',
      actorId: actor.id,
      actorName: actor.name,
      storeId: store.id,
      summary: `Création du compte ADMIN ${admin.email} pour ${store.name}`,
    });
    this.save();
    return { ok: true, store: clone(store) };
  }

  updateBoutique(
    actor: PublicStaffUser,
    id: string,
    patch: {
      name?: string;
      city?: string;
      address?: string;
      organizationId?: string;
      description?: string;
      specialty?: string;
      phone?: string;
      openingHours?: string;
    },
  ): { ok: true; store: Store } | { ok: false; error: string } {
    if (actor.role !== 'SUPERADMIN') return { ok: false, error: 'Réservé au superadmin.' };
    const store = this.stores.find((s) => s.id === id);
    if (!store) return { ok: false, error: 'Boutique introuvable.' };
    if (patch.organizationId && !this.exploitants.some((e) => e.id === patch.organizationId)) {
      return { ok: false, error: 'Exploitant introuvable.' };
    }
    if (patch.name !== undefined) store.name = String(patch.name).trim().slice(0, 180) || store.name;
    if (patch.city !== undefined) store.city = String(patch.city).trim().slice(0, 120) || store.city;
    if (patch.address !== undefined) store.address = String(patch.address).trim().slice(0, 240);
    if (patch.organizationId !== undefined) store.organizationId = patch.organizationId;
    if (patch.description !== undefined) store.description = String(patch.description).replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, 2000);
    if (patch.specialty !== undefined) store.specialty = String(patch.specialty).replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, 160);
    if (patch.phone !== undefined) store.phone = String(patch.phone).replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, 40);
    if (patch.openingHours !== undefined) store.openingHours = String(patch.openingHours).replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, 240);
    this.addAudit({
      entityType: 'store',
      entityId: store.id,
      action: 'boutique.updated',
      actorId: actor.id,
      actorName: actor.name,
      storeId: store.id,
      summary: `Modification boutique ${store.name}`,
    });
    this.save();
    return { ok: true, store: clone(store) };
  }

  transitionBoutique(
    actor: PublicStaffUser,
    id: string,
    action: 'activate' | 'suspend' | 'reactivate' | 'archive',
    motif: string,
  ): { ok: true; store: Store } | { ok: false; error: string } {
    if (actor.role !== 'SUPERADMIN') return { ok: false, error: 'Réservé au superadmin.' };
    const store = this.stores.find((s) => s.id === id);
    if (!store) return { ok: false, error: 'Boutique introuvable.' };
    const reason = String(motif ?? '').replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, 400);
    if (!reason) return { ok: false, error: 'Motif requis.' };
    const current = store.lifecycle ?? (store.status === 'active' ? 'ACTIVE' : 'BROUILLON');
    let target: Store['lifecycle'];
    if (action === 'activate') {
      if (current !== 'EN_CONFIGURATION' && current !== 'BROUILLON') return { ok: false, error: 'Transition invalide.' };
      target = 'ACTIVE';
    } else if (action === 'suspend') {
      if (current !== 'ACTIVE') return { ok: false, error: 'Transition invalide.' };
      target = 'SUSPENDUE';
    } else if (action === 'reactivate') {
      if (current !== 'SUSPENDUE') return { ok: false, error: 'Transition invalide.' };
      target = 'ACTIVE';
    } else {
      if (current === 'ACTIVE') return { ok: false, error: 'Clôture contrôlée exigée (passer par suspension).' };
      target = 'ARCHIVEE';
    }
    store.lifecycle = target;
    store.status = target === 'ACTIVE' ? 'active' : 'inactive';
    store.published = target === 'ACTIVE';
    if (target === 'ARCHIVEE') store.archivedAt = new Date().toISOString();
    this.addAudit({
      entityType: 'store',
      entityId: store.id,
      action: `boutique.${action}`,
      actorId: actor.id,
      actorName: actor.name,
      storeId: store.id,
      summary: `Boutique ${store.name} → ${target} — motif: ${reason}`,
    });
    this.bumpVersion();
    this.save();
    return { ok: true, store: clone(store) };
  }

  inviteBoutiqueAdmin(
    actor: PublicStaffUser,
    storeId: string,
    input: { name?: string; email: string },
  ): { ok: true; invitationToken: string; userId: string } | { ok: false; error: string } {
    if (actor.role !== 'SUPERADMIN') return { ok: false, error: 'Réservé au superadmin.' };
    const store = this.stores.find((s) => s.id === storeId);
    if (!store) return { ok: false, error: 'Boutique introuvable.' };
    const email = String(input.email ?? '').trim().toLowerCase();
    if (!email) return { ok: false, error: 'E-mail requis.' };
    let user = this.staffUsers.find((u) => u.email.toLowerCase() === email);
    if (user && user.role !== 'ADMIN') {
      return { ok: false, error: 'Cette adresse est déjà utilisée par un compte qui n’est pas ADMIN.' };
    }
    if (!user) {
      user = {
        id: `usr-${crypto.randomUUID().slice(0, 8)}`,
        name: String(input.name ?? email).slice(0, 120),
        email,
        role: 'ADMIN',
        storeIds: [storeId],
        permissions: ROLE_PERMISSIONS.ADMIN,
        active: true,
        passwordHash: hashPassword(crypto.randomUUID()),
      };
      this.staffUsers.push(user);
    } else if (!user.storeIds.includes(storeId)) {
      user.storeIds.push(storeId);
    }
    const u = user as StaffUser;
    const membership: Membership = {
      id: `mem-${crypto.randomUUID().slice(0, 8)}`,
      userId: u.id,
      organizationId: store.organizationId ?? '',
      boutiqueId: storeId,
      role: 'ADMIN',
      status: 'INVITED',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    this.memberships.push(membership);
    const { token } = this.createOneTimeToken(u.id, 'INVITATION', 7 * 24 * 3600, { email, storeId, membershipId: membership.id });
    this.addAudit({
      entityType: 'store',
      entityId: store.id,
      action: 'boutique.admin_invited',
      actorId: actor.id,
      actorName: actor.name,
      storeId: store.id,
      summary: `Invitation Admin ${email} pour ${store.name}`,
    });
    this.save();
    return { ok: true, invitationToken: token, userId: u.id };
  }

  updateBoutiqueAdminCredentials(
    actor: PublicStaffUser,
    storeId: string,
    adminId: string,
    newEmail: unknown,
    newPassword: unknown,
  ): { ok: true; user: PublicStaffUser; revokedSessions: number } | { ok: false; error: string } {
    if (actor.role !== 'SUPERADMIN') return { ok: false, error: 'Réservé au superadmin.' };

    const store = this.stores.find((entry) => entry.id === storeId);
    if (!store) return { ok: false, error: 'Boutique introuvable.' };

    const admin = this.staffUsers.find((entry) => entry.id === adminId);
    if (!admin || admin.role !== 'ADMIN' || !admin.storeIds.includes(storeId)) {
      return { ok: false, error: 'Administrateur de cette boutique introuvable.' };
    }

    const email = String(newEmail ?? '').trim().toLowerCase().slice(0, 160);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return { ok: false, error: 'Nouvelle adresse e-mail invalide.' };
    }
    if (this.staffUsers.some((user) => user.id !== admin.id && user.email.toLowerCase() === email)) {
      return { ok: false, error: 'Cette adresse e-mail est déjà utilisée.' };
    }

    const password = String(newPassword ?? '');
    const passwordCheck = validatePasswordStrength(password);
    if (!passwordCheck.ok) return passwordCheck;

    const emailChanged = admin.email !== email;
    admin.email = email;
    admin.passwordHash = hashPassword(password);
    const revokedSessions = this.revokeAllStaffSessions(admin.id);
    this.addAudit({
      entityType: 'user',
      entityId: admin.id,
      action: 'boutique.admin_credentials_updated',
      actorId: actor.id,
      actorName: actor.name,
      storeId: store.id,
      summary: `${emailChanged ? 'Modification e-mail et réinitialisation' : 'Réinitialisation'} du mot de passe ADMIN ${admin.email} pour ${store.name}`,
    });
    this.save();
    return { ok: true, user: sanitizeUser(admin), revokedSessions };
  }

  boutiqueHistory(storeId: string): AuditLog[] {
    return this.auditLogs
      .filter((e) => e.entityId === storeId || e.storeId === storeId)
      .slice(-50)
      .reverse()
      .map((e) => clone(e));
  }

  platformDashboard(): {
    total: number;
    byLifecycle: Record<string, number>;
    pendingInvitations: number;
    alerts: number;
  } {
    const byLifecycle: Record<string, number> = { BROUILLON: 0, EN_CONFIGURATION: 0, ACTIVE: 0, SUSPENDUE: 0, ARCHIVEE: 0 };
    for (const s of this.stores) {
      const lc = s.lifecycle ?? (s.status === 'active' ? 'ACTIVE' : 'BROUILLON');
      byLifecycle[lc] = (byLifecycle[lc] ?? 0) + 1;
    }
    return {
      total: this.stores.length,
      byLifecycle,
      pendingInvitations: this.memberships.filter((m) => m.status === 'INVITED').length,
      alerts: byLifecycle.SUSPENDUE + this.messengerNotifications.filter((n) => !n.read).length,
    };
  }

  // =========================================================================
  // M04 — Activation / suspension / réactivation (autorité du cycle de vie)
  // =========================================================================

  listLifecycleBlocks(boutiqueId: string): LifecycleBlock[] {
    return this.lifecycleBlocks.filter((b) => b.boutiqueId === boutiqueId).map((b) => clone(b));
  }

  addLifecycleBlock(
    actor: PublicStaffUser,
    boutiqueId: string,
    type: LifecycleBlock['type'],
    reasonCode: string,
    reasonSummary: string,
  ): { ok: true; block: LifecycleBlock } | { ok: false; error: string } {
    if (!this.stores.some((s) => s.id === boutiqueId)) return { ok: false, error: 'Boutique introuvable.' };
    const block: LifecycleBlock = {
      id: `blk-${crypto.randomUUID().slice(0, 8)}`,
      boutiqueId,
      type,
      status: 'ACTIVE',
      reasonCode: reasonCode.slice(0, 60),
      reasonSummary: reasonSummary.slice(0, 300),
      createdAt: new Date().toISOString(),
    };
    this.lifecycleBlocks.push(block);
    this.addAudit({ entityType: 'store', entityId: boutiqueId, action: 'lifecycle.block.opened', actorId: actor.id, actorName: actor.name, storeId: boutiqueId, summary: `Blocage ${type}: ${reasonSummary}` });
    this.save();
    return { ok: true, block: clone(block) };
  }

  clearLifecycleBlock(actor: PublicStaffUser, blockId: string): { ok: true } | { ok: false; error: string } {
    const block = this.lifecycleBlocks.find((b) => b.id === blockId);
    if (!block) return { ok: false, error: 'Blocage introuvable.' };
    block.status = 'CLEARED';
    block.clearedAt = new Date().toISOString();
    this.addAudit({ entityType: 'store', entityId: block.boutiqueId, action: 'lifecycle.block.cleared', actorId: actor.id, actorName: actor.name, storeId: block.boutiqueId, summary: `Blocage levé ${block.type}` });
    this.save();
    return { ok: true };
  }

  // Liaison M03 → M04 : ouvre/ferme le blocage financier selon l'abonnement
  syncFinancialBlock(boutiqueId: string): void {
    const sub = this.subscriptions.find((s) => s.storeId === boutiqueId);
    const financialActive = sub ? sub.status === 'past_due' || sub.status === 'suspended' : true;
    const existing = this.lifecycleBlocks.find((b) => b.boutiqueId === boutiqueId && b.type === 'FINANCIAL' && b.status === 'ACTIVE');
    if (financialActive && !existing) {
      this.lifecycleBlocks.push({ id: `blk-${crypto.randomUUID().slice(0, 8)}`, boutiqueId, type: 'FINANCIAL', status: 'ACTIVE', reasonCode: 'SUBSCRIPTION_PAST_DUE', reasonSummary: 'Abonnement SaaS en retard ou suspendu', createdAt: new Date().toISOString() });
      this.appendOutbox('boutique.lifecycle.block.opened.v1', { boutiqueId, type: 'FINANCIAL' });
      this.save();
    } else if (!financialActive && existing) {
      existing.status = 'CLEARED';
      existing.clearedAt = new Date().toISOString();
      this.appendOutbox('boutique.lifecycle.block.cleared.v1', { boutiqueId, type: 'FINANCIAL' });
      this.save();
    }
  }

  eligibility(boutiqueId: string): { eligible: boolean; checks: EligibilityCheck[] } {
    const store = this.stores.find((s) => s.id === boutiqueId);
    const checks: EligibilityCheck[] = [];
    checks.push({ code: 'BOUTIQUE_EXISTS', label: 'Boutique existante', result: store ? 'SATISFAIT' : 'NON_SATISFAIT', source: 'M01' });
    const hasAdmin = this.staffUsers.some((u) => u.active && u.role === 'ADMIN' && u.storeIds.includes(boutiqueId));
    checks.push({ code: 'ADMIN_PRINCIPAL_READY', label: 'Admin principal actif', result: hasAdmin ? 'SATISFAIT' : 'NON_SATISFAIT', source: 'M05' });
    const exploitant = store?.organizationId ? this.exploitants.find((e) => e.id === store.organizationId) : undefined;
    checks.push({ code: 'COMPLIANCE_VALID', label: 'Conformité exploitant (M02)', result: exploitant?.status === 'VERIFIED' ? 'SATISFAIT' : exploitant ? 'NON_SATISFAIT' : 'EN_ATTENTE', source: 'M02' });
    const sub = this.subscriptions.find((s) => s.storeId === boutiqueId);
    checks.push({ code: 'SUBSCRIPTION_ELIGIBLE', label: 'Abonnement SaaS (M03)', result: sub && sub.status === 'active' ? 'SATISFAIT' : sub ? 'NON_SATISFAIT' : 'EN_ATTENTE', source: 'M03' });
    const activeBlocks = this.lifecycleBlocks.filter((b) => b.boutiqueId === boutiqueId && b.status === 'ACTIVE');
    checks.push({ code: 'NO_ACTIVE_BLOCKS', label: 'Aucun blocage actif', result: activeBlocks.length === 0 ? 'SATISFAIT' : 'NON_SATISFAIT', source: 'M04' });
    const eligible = checks.every((c) => c.result === 'SATISFAIT');
    return { eligible, checks };
  }

  createLifecycleRequest(
    actor: PublicStaffUser,
    boutiqueId: string,
    type: LifecycleRequest['type'],
    reason: string,
  ): { ok: true; request: LifecycleRequest } | { ok: false; error: string } {
    if (!this.stores.some((s) => s.id === boutiqueId)) return { ok: false, error: 'Boutique introuvable.' };
    const open = this.lifecycleRequests.find((r) => r.boutiqueId === boutiqueId && r.type === type && r.status === 'SUBMITTED');
    if (open) return { ok: false, error: 'Une demande est déjà en cours pour cette boutique.' };
    const req: LifecycleRequest = {
      id: `lreq-${crypto.randomUUID().slice(0, 8)}`,
      boutiqueId,
      type,
      status: 'SUBMITTED',
      requestedById: actor.id,
      requestedByName: actor.name,
      reason: reason.slice(0, 400),
      createdAt: new Date().toISOString(),
    };
    this.lifecycleRequests.push(req);
    this.addAudit({ entityType: 'store', entityId: boutiqueId, action: `lifecycle.request.${type.toLowerCase()}`, actorId: actor.id, actorName: actor.name, storeId: boutiqueId, summary: `Demande ${type} — ${reason}` });
    this.save();
    return { ok: true, request: clone(req) };
  }

  decideLifecycleRequest(
    actor: PublicStaffUser,
    requestId: string,
    approve: boolean,
    reason: string,
  ): { ok: true; request: LifecycleRequest; boutique?: Store } | { ok: false; error: string } {
    const req = this.lifecycleRequests.find((r) => r.id === requestId);
    if (!req) return { ok: false, error: 'Demande introuvable.' };
    if (req.status !== 'SUBMITTED') return { ok: false, error: 'Demande déjà traitée.' };
    if (req.requestedById === actor.id) return { ok: false, error: 'Auto-approbation interdite.' };
    req.status = approve ? 'APPROVED' : 'REJECTED';
    req.decidedById = actor.id;
    req.decidedByName = actor.name;
    req.decisionReason = reason.slice(0, 400);
    req.decidedAt = new Date().toISOString();
    let boutique: Store | undefined;
    if (approve) {
      const elig = this.eligibility(req.boutiqueId);
      if (req.type !== 'SUSPEND' && !elig.eligible) {
        req.status = 'REJECTED';
        req.decisionReason = 'Préconditions non satisfaites.';
        this.save();
        return { ok: false, error: 'Préconditions non satisfaites.' };
      }
      const action = req.type === 'ACTIVATE' ? 'activate' : req.type === 'SUSPEND' ? 'suspend' : 'reactivate';
      const res = this.transitionBoutique(actor, req.boutiqueId, action, reason || req.reason || 'Décision M04');
      if (!res.ok) {
        req.status = 'REJECTED';
        this.save();
        return { ok: false, error: res.error };
      }
      boutique = res.store;
    }
    this.addAudit({ entityType: 'store', entityId: req.boutiqueId, action: `lifecycle.decision.${approve ? 'approved' : 'rejected'}`, actorId: actor.id, actorName: actor.name, storeId: req.boutiqueId, summary: `Décision ${req.type} ${approve ? 'approuvée' : 'refusée'}${reason ? ` — ${reason}` : ''}` });
    this.save();
    return { ok: true, request: clone(req), boutique };
  }

  listLifecycleRequests(status?: string): LifecycleRequest[] {
    return this.lifecycleRequests
      .filter((r) => !status || r.status === status)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((r) => clone(r));
  }

  lifecycleOverview(): { byStatus: Record<string, number>; activeBlocks: number; pendingRequests: number } {
    const byStatus: Record<string, number> = { BROUILLON: 0, EN_CONFIGURATION: 0, ACTIVE: 0, SUSPENDUE: 0, ARCHIVEE: 0 };
    for (const s of this.stores) {
      const lc = s.lifecycle ?? (s.status === 'active' ? 'ACTIVE' : 'BROUILLON');
      byStatus[lc] = (byStatus[lc] ?? 0) + 1;
    }
    return {
      byStatus,
      activeBlocks: this.lifecycleBlocks.filter((b) => b.status === 'ACTIVE').length,
      pendingRequests: this.lifecycleRequests.filter((r) => r.status === 'SUBMITTED').length,
    };
  }

  listSubscriptions(actor: PublicStaffUser): SubscriptionRecord[] {
    if (actor.role !== 'SUPERADMIN') return [];
    return this.subscriptions.map((s) => clone(s));
  }

  // M03 — Abonnement du personnel (Admin boutique)
  getSubscriptionForStaff(actor: PublicStaffUser): SubscriptionRecord | undefined {
    const storeId = actor.storeIds[0];
    if (!storeId) return undefined;
    const sub = this.subscriptions.find((s) => s.storeId === storeId);
    return sub ? clone(sub) : undefined;
  }

  upgradeSubscription(
    actor: PublicStaffUser,
    plan: SubscriptionPlan,
    cycle: 'monthly' | 'annual',
  ): { ok: true; subscription: SubscriptionRecord } | { ok: false; error: string } {
    const storeId = actor.storeIds[0];
    if (!storeId) return { ok: false, error: 'Aucune boutique associée.' };
    const sub = this.subscriptions.find((s) => s.storeId === storeId);
    if (!sub) return { ok: false, error: 'Abonnement introuvable.' };
    const catalog = SUBSCRIPTION_PLAN_CATALOG.find((p) => p.plan === plan);
    if (!catalog) return { ok: false, error: 'Plan invalide.' };
    const order = (p: SubscriptionPlan) => VALID_SUBSCRIPTION_PLANS.indexOf(p);
    if (order(plan) < order(sub.plan)) {
      return { ok: false, error: 'Le changement vers un plan inférieur doit être demandé au support.' };
    }
    sub.plan = plan;
    sub.cycle = cycle;
    sub.monthlyFee = catalog.monthlyFee;
    sub.annualFee = catalog.annualFee;
    sub.quotaUsers = catalog.quotaUsers;
    sub.quotaProducts = catalog.quotaProducts;
    sub.quotaSales = catalog.quotaSales;
    sub.status = plan === 'trial' ? 'trial' : 'active';
    const months = cycle === 'annual' ? 12 : 1;
    const base = new Date(sub.renewalDate);
    const next = Number.isNaN(base.getTime()) ? new Date() : base;
    next.setMonth(next.getMonth() + months);
    sub.renewalDate = next.toISOString();
    sub.updatedAt = new Date().toISOString();
    this.syncFinancialBlock(storeId);
    this.addAudit({ entityType: 'store', entityId: storeId, action: 'subscription.upgraded', actorId: actor.id, actorName: actor.name, storeId, summary: `Abonnement ${sub.storeName} → ${catalog.label} (${cycle})` });
    this.save();
    return { ok: true, subscription: clone(sub) };
  }

  // M03 — Souscription idempotente (prix serveur, consentement)
  createSubscriptionOrder(
    actor: PublicStaffUser,
    input: { plan: SubscriptionPlan; cycle: 'monthly' | 'annual'; idempotencyKey?: string; consent?: boolean },
  ): { ok: true; order: SubscriptionOrder; subscription: SubscriptionRecord } | { ok: false; error: string } {
    const storeId = actor.storeIds[0];
    if (!storeId) return { ok: false, error: 'Aucune boutique associée.' };
    const sub = this.subscriptions.find((s) => s.storeId === storeId);
    if (!sub) return { ok: false, error: 'Abonnement introuvable.' };
    if (!input.consent) return { ok: false, error: 'Consentement requis.' };
    const catalog = SUBSCRIPTION_PLAN_CATALOG.find((p) => p.plan === input.plan);
    if (!catalog) return { ok: false, error: 'Plan invalide.' };
    const key = input.idempotencyKey?.trim();
    if (key) {
      const existing = this.subscriptionOrders.find((o) => o.idempotencyKey === key && o.storeId === storeId);
      if (existing) {
        const current = this.subscriptions.find((s) => s.storeId === storeId)!;
        return { ok: true, order: clone(existing), subscription: clone(current) };
      }
    }
    // Prix calculé serveur (jamais depuis le navigateur)
    const amount = input.cycle === 'annual' ? catalog.annualFee : catalog.monthlyFee;
    const order: SubscriptionOrder = {
      id: `sord-${crypto.randomUUID().slice(0, 8)}`,
      storeId,
      storeName: sub.storeName,
      plan: input.plan,
      cycle: input.cycle,
      amount,
      currency: 'Ar',
      status: 'CONFIRMED',
      idempotencyKey: key,
      consent: true,
      createdAt: new Date().toISOString(),
    };
    this.subscriptionOrders.push(order);
    if (this.subscriptionOrders.length > 2000) this.subscriptionOrders.splice(0, this.subscriptionOrders.length - 2000);
    const applied = this.upgradeSubscription(actor, input.plan, input.cycle);
    if (!applied.ok) return { ok: false, error: applied.error };
    this.addAudit({ entityType: 'store', entityId: storeId, action: 'subscription.order.created', actorId: actor.id, actorName: actor.name, storeId, summary: `Souscription ${catalog.label} (${input.cycle}) — ${amount} Ar` });
    this.save();
    return { ok: true, order: clone(order), subscription: applied.subscription };
  }

  // M03 — Consommation des quotas (calcul depuis les données réelles)
  getQuotaUsage(storeId: string): QuotaUsage {
    const sub = this.subscriptions.find((s) => s.storeId === storeId);
    const users = this.staffUsers.filter((u) => u.active && u.storeIds.includes(storeId)).length;
    const products = this.products.filter((p) => p.storeId === storeId).length;
    const monthStart = new Date();
    monthStart.setDate(1);
    monthStart.setHours(0, 0, 0, 0);
    const sales = this.orders.filter((o) => o.storeAllocations.some((a) => a.storeId === storeId) && new Date(o.createdAt).getTime() >= monthStart.getTime()).length;
    return {
      storeId,
      period: monthStart.toISOString().slice(0, 7),
      users: { used: users, limit: sub?.quotaUsers ?? 0 },
      products: { used: products, limit: sub?.quotaProducts ?? null },
      sales: { used: sales, limit: sub?.quotaSales ?? null },
      updatedAt: new Date().toISOString(),
    };
  }

  // =========================================================================
  // M03 — Facturation SaaS (factures, paiements, avoirs, promotions, outbox)
  // =========================================================================

  private appendOutbox(topic: string, payload: Record<string, unknown>): void {
    this.outboxEvents.push({ id: `out-${crypto.randomUUID().slice(0, 8)}`, topic, payload, status: 'PENDING', createdAt: new Date().toISOString() });
    if (this.outboxEvents.length > 1000) this.outboxEvents.splice(0, this.outboxEvents.length - 1000);
  }

  listOutbox(): OutboxEvent[] {
    return this.outboxEvents.slice(-50).reverse().map((e) => clone(e));
  }

  // M06 — Délégations temporaires + droits effectifs
  listDelegations(boutiqueId?: string): AccessDelegation[] {
    return this.accessDelegations
      .filter((d) => !boutiqueId || d.boutiqueId === boutiqueId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((d) => clone(d));
  }

  createDelegation(
    actor: PublicStaffUser,
    input: { boutiqueId: string; granteeId: string; permissions: string[]; endsAt: string; reason: string },
  ): { ok: true; delegation: AccessDelegation } | { ok: false; error: string } {
    const grantorPerms = ROLE_PERMISSIONS[actor.role] ?? [];
    const grantee = this.staffUsers.find((u) => u.id === input.granteeId);
    if (!grantee) return { ok: false, error: 'Bénéficiaire introuvable.' };
    if (grantee.id === actor.id) return { ok: false, error: 'Auto-délégation interdite.' };
    if (actor.role === 'ADMIN' && grantee.role === 'ADMIN') return { ok: false, error: 'Délégation Admin↔Admin interdite.' };
    const requested = Array.isArray(input.permissions) ? input.permissions : [];
    if (requested.length === 0) return { ok: false, error: 'Permissions requises.' };
    const notDelegable = requested.filter((p) => !grantorPerms.includes(p as never));
    if (notDelegable.length > 0) return { ok: false, error: `Permissions non délégables: ${notDelegable.join(', ')}` };
    const ends = new Date(input.endsAt).getTime();
    if (!input.endsAt || Number.isNaN(ends) || ends <= Date.now()) return { ok: false, error: 'Date de fin invalide.' };
    const delegation: AccessDelegation = {
      id: `del-${crypto.randomUUID().slice(0, 8)}`,
      boutiqueId: input.boutiqueId,
      grantorId: actor.id,
      grantorName: actor.name,
      granteeId: grantee.id,
      granteeName: grantee.name,
      permissions: requested.slice(0, 50),
      startsAt: new Date().toISOString(),
      endsAt: new Date(ends).toISOString(),
      status: 'ACTIVE',
      reason: String(input.reason ?? '').slice(0, 300),
      createdAt: new Date().toISOString(),
    };
    this.accessDelegations.push(delegation);
    this.addAudit({ entityType: 'user', entityId: grantee.id, action: 'access.delegation.created', actorId: actor.id, actorName: actor.name, storeId: input.boutiqueId || null, summary: `Délégation ${requested.length} permission(s) à ${grantee.name}` });
    this.save();
    return { ok: true, delegation: clone(delegation) };
  }

  revokeDelegation(actor: PublicStaffUser, id: string): { ok: true } | { ok: false; error: string } {
    const d = this.accessDelegations.find((x) => x.id === id);
    if (!d) return { ok: false, error: 'Délégation introuvable.' };
    if (d.grantorId !== actor.id && actor.role !== 'SUPERADMIN') return { ok: false, error: 'Accès refusé.' };
    d.status = 'REVOKED';
    this.addAudit({ entityType: 'user', entityId: d.granteeId, action: 'access.delegation.revoked', actorId: actor.id, actorName: actor.name, storeId: d.boutiqueId || null, summary: `Révocation délégation ${d.id}` });
    this.save();
    return { ok: true };
  }

  effectivePermissions(userId: string): string[] {
    const user = this.staffUsers.find((u) => u.id === userId);
    const base = user ? ROLE_PERMISSIONS[user.role] ?? [] : [];
    const now = Date.now();
    const delegated = this.accessDelegations
      .filter((d) => d.granteeId === userId && d.status === 'ACTIVE' && new Date(d.startsAt).getTime() <= now && new Date(d.endsAt).getTime() >= now)
      .flatMap((d) => d.permissions);
    return Array.from(new Set([...base, ...delegated]));
  }

  myAccess(userId: string): { role: string; storeIds: string[]; permissions: string[] } | undefined {
    const user = this.staffUsers.find((u) => u.id === userId);
    if (!user) return undefined;
    return { role: user.role, storeIds: user.storeIds, permissions: this.effectivePermissions(userId) };
  }

  // =========================================================================
  // MEDIA sécurisé (vidéo / PDF / formation) — upload admin, download payant
  // =========================================================================
  // M03 — Contrôle sécurité des fichiers (antivirus léger : signatures + types actifs)
  private fileSafety(mimeType: string, contentBase64: string): { ok: true } | { ok: false; error: string } {
    const buf = Buffer.from(contentBase64, 'base64');
    if (buf.length < 4) return { ok: false, error: 'Fichier vide ou invalide.' };
    const head = buf.subarray(0, 8).toString('hex');
    const lower = (mimeType || '').toLowerCase();
    if (lower.includes('html') || lower.includes('svg') || lower.includes('javascript') || lower.includes('x-sh')) {
      return { ok: false, error: 'Type de fichier actif interdit.' };
    }
    if (lower.includes('pdf') && !head.startsWith('255044462d')) return { ok: false, error: 'PDF invalide (signature).' };
    if (lower.includes('png') && !head.startsWith('89504e47')) return { ok: false, error: 'PNG invalide (signature).' };
    if ((lower.includes('jpeg') || lower.includes('jpg')) && !head.startsWith('ffd8ff')) return { ok: false, error: 'JPEG invalide (signature).' };
    if (lower.includes('mp4') && buf.subarray(4, 8).toString() !== 'ftyp') return { ok: false, error: 'MP4 invalide (signature).' };
    if (lower.includes('zip') && !head.startsWith('504b0304')) return { ok: false, error: 'ZIP invalide (signature).' };
    return { ok: true };
  }

  async addMediaAsset(
    actor: PublicStaffUser,
    input: { storeId: string; productId?: string; type: MediaAsset['type']; title: string; fileName: string; mimeType: string; contentBase64: string; requiresPayment?: boolean },
  ): Promise<{ ok: true; asset: MediaAsset } | { ok: false; error: string }> {
    if (actor.role !== 'SUPERADMIN' && !actor.storeIds.includes(input.storeId)) {
      return { ok: false, error: 'Accès refusé à cette boutique.' };
    }
    if (!input.contentBase64) return { ok: false, error: 'Fichier requis.' };
    const safe = this.fileSafety(input.mimeType, input.contentBase64);
    if (!safe.ok) return { ok: false, error: safe.error };
    const { getStorage, newStorageKey } = await import('../../infrastructure/storage/object-storage.ts');
    const store = getStorage();
    let storageKey: string | undefined;
    let contentBase64 = input.contentBase64;
    if (store) {
      const buf = Buffer.from(input.contentBase64, 'base64');
      storageKey = newStorageKey('media', input.fileName);
      await store.put(storageKey, buf, input.mimeType);
      contentBase64 = '';
    }
    const asset: MediaAsset & { contentBase64: string } = {
      id: `med-${crypto.randomUUID().slice(0, 8)}`,
      storeId: input.storeId,
      productId: input.productId,
      type: input.type,
      title: String(input.title ?? input.fileName).slice(0, 180),
      fileName: String(input.fileName ?? 'fichier').slice(0, 200),
      mimeType: String(input.mimeType ?? 'application/octet-stream').slice(0, 80),
      size: Math.floor((input.contentBase64.length * 3) / 4),
      requiresPayment: input.requiresPayment !== false,
      status: 'ACTIVE',
      createdAt: new Date().toISOString(),
      storageKey,
      contentBase64,
    };
    this.mediaAssets.push(asset);
    this.addAudit({ entityType: 'store', entityId: input.storeId, action: 'media.upload', actorId: actor.id, actorName: actor.name, storeId: input.storeId, summary: `Média ${asset.title} (${asset.type})` });
    this.save();
    const { contentBase64: _omit, storageKey: _storageKey, ...meta } = asset;
    return { ok: true, asset: clone(meta) };
  }

  listMediaAssets(storeId?: string): MediaAsset[] {
    return this.mediaAssets
      .filter((m) => !storeId || m.storeId === storeId)
      .map((m) => {
        const { contentBase64: _omit, storageKey: _storageKey, ...meta } = m;
        return clone(meta);
      });
  }

  deleteMediaAsset(actor: PublicStaffUser, id: string): { ok: true } | { ok: false; error: string } {
    const idx = this.mediaAssets.findIndex((m) => m.id === id);
    if (idx === -1) return { ok: false, error: 'Média introuvable.' };
    if (actor.role !== 'SUPERADMIN' && !actor.storeIds.includes(this.mediaAssets[idx].storeId)) {
      return { ok: false, error: 'Accès refusé.' };
    }
    this.mediaAssets.splice(idx, 1);
    this.save();
    return { ok: true };
  }

  // Le client peut télécharger si le média est gratuit OU s'il a une commande payée couvrant la boutique/produit.
  canClientDownloadMedia(clientId: string, mediaId: string): boolean {
    const media = this.mediaAssets.find((m) => m.id === mediaId && m.status === 'ACTIVE');
    if (!media) return false;
    if (!media.requiresPayment) return true;
    const account = this.clientAccounts.find((c) => c.id === clientId);
    if (!account) return false;
    const paid = this.orders.some((o) => {
      if (o.customerId !== account.customerId || o.paymentStatus !== 'paid') return false;
      if (media.productId) return o.items.some((it) => it.productId === media.productId);
      return o.storeAllocations.some((a) => a.storeId === media.storeId);
    });
    return paid;
  }

  getMediaForDownload(clientId: string, mediaId: string): { ok: true; media: MediaAsset & { contentBase64: string } } | { ok: false; error: string; status: number } {
    const media = this.mediaAssets.find((m) => m.id === mediaId && m.status === 'ACTIVE');
    if (!media) return { ok: false, error: 'Média introuvable.', status: 404 };
    if (!this.canClientDownloadMedia(clientId, mediaId)) {
      return { ok: false, error: 'Paiement requis pour télécharger ce média.', status: 402 };
    }
    return { ok: true, media: clone(media) };
  }

  // =========================================================================
  // PAIEMENTS Mobile Money / Carte — validation caisse → admin → propriétaire
  // =========================================================================
  listPublicPaymentDestinations(storeIds?: string[]): Array<Pick<PaymentDestination, 'id' | 'storeId' | 'method' | 'label' | 'accountIdentifier' | 'accountHolderName' | 'provider'>> {
    const allowed = storeIds?.length ? new Set(storeIds.filter(Boolean)) : null;
    return this.paymentDestinations
      .filter((d) => d.active)
      .filter((d) => !allowed || allowed.has(d.storeId))
      .map((d) => ({
        id: d.id,
        storeId: d.storeId,
        method: d.method,
        label: d.label,
        accountIdentifier: d.accountIdentifier,
        accountHolderName: d.accountHolderName,
        provider: d.provider,
      }));
  }

  createPaymentRequest(
    input: {
      storeId: string;
      orderId?: string;
      orderNumber?: string;
      customerId?: string;
      amount: number;
      currency?: string;
      method: PaymentRequest['method'];
      reference: string;
      smsProof?: string;
      beneficiaryPhone?: string;
      beneficiaryName?: string;
      payerPhone?: string;
      payerName?: string;
      simRegisteredName?: string;
      idempotencyKey?: string;
      submittedById?: string;
    },
  ): { ok: true; payment: PaymentRequest; deduplicated?: boolean } | { ok: false; error: string } {
    const cleanRef = String(input.reference ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim();
    if (!cleanRef) return { ok: false, error: 'Référence de transfert requise.' };
    if (!Number.isFinite(input.amount) || input.amount <= 0) return { ok: false, error: 'Montant invalide.' };
    const cleanIdem = input.idempotencyKey?.trim().slice(0, 120);
    if (cleanIdem) {
      const existing = this.paymentRequests.find(
        (p) => p.idempotencyKey === cleanIdem && p.storeId === input.storeId,
      );
      if (existing) {
        return { ok: true, payment: clone(existing), deduplicated: true };
      }
    }
    const cleanText = (val: string | undefined, max: number): string | undefined => {
      if (!val) return undefined;
      const s = String(val).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
      return s || undefined;
    };
    const now = new Date().toISOString();
    const actorName = cleanText(input.payerName, 120) ?? 'Client';
    const payment: PaymentRequest = {
      id: `payr-${crypto.randomUUID().slice(0, 8)}`,
      storeId: input.storeId,
      orderId: input.orderId,
      orderNumber: cleanText(input.orderNumber, 60),
      customerId: input.customerId,
      amount: Math.round(input.amount),
      currency: input.currency ?? 'Ar',
      method: input.method,
      reference: cleanRef.slice(0, 80),
      smsProof: cleanText(input.smsProof, 500),
      beneficiaryPhone: cleanText(input.beneficiaryPhone, 40),
      beneficiaryName: cleanText(input.beneficiaryName, 120),
      payerPhone: cleanText(input.payerPhone, 30),
      payerName: cleanText(input.payerName, 120),
      simRegisteredName: cleanText(input.simRegisteredName, 120),
      idempotencyKey: cleanIdem,
      status: 'SUBMITTED',
      submittedById: input.submittedById,
      history: [{ step: 'SUBMITTED', actorId: input.submittedById ?? '', actorName, at: now }],
      createdAt: now,
      updatedAt: now,
    };
    this.paymentRequests.push(payment);
    this.addAudit({
      entityType: 'payment',
      entityId: payment.id,
      action: 'payment.submitted',
      actorId: input.submittedById ?? '',
      actorName,
      storeId: input.storeId,
      summary: `Déclaration ${payment.method} ${payment.amount} Ar réf ${payment.reference}${payment.simRegisteredName ? ` (puce: ${payment.simRegisteredName})` : ''}`,
    });
    this.save();
    return { ok: true, payment: clone(payment), deduplicated: false };
  }

  listPaymentRequests(storeIds?: string | string[]): PaymentRequest[] {
    const allowed =
      storeIds === undefined
        ? null
        : Array.isArray(storeIds)
          ? new Set(storeIds.filter(Boolean))
          : storeIds
            ? new Set([storeIds])
            : new Set<string>();
    return this.paymentRequests
      .filter((p) => !allowed || allowed.has(p.storeId))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((p) => clone(p));
  }

  listClientPayments(customerId: string): PaymentRequest[] {
    return this.paymentRequests.filter((p) => p.customerId === customerId).map((p) => clone(p));
  }

  private transitionPayment(
    actor: PublicStaffUser,
    id: string,
    expected: PaymentRequest['status'],
    target: PaymentRequest['status'],
    field: 'cashierVerifiedById' | 'adminApprovedById' | 'ownerApprovedById',
    action: string,
  ): { ok: true; payment: PaymentRequest } | { ok: false; error: string } {
    const p = this.paymentRequests.find((x) => x.id === id);
    if (!p) return { ok: false, error: 'Paiement introuvable.' };
    if (!actor.storeIds.includes(p.storeId) && actor.role !== 'SUPERADMIN') return { ok: false, error: 'Accès refusé.' };
    if (p.status !== expected) return { ok: false, error: `Étape requise: ${expected}.` };
    p[field] = actor.id;
    p.status = target;
    p.updatedAt = new Date().toISOString();
    p.history = [...(p.history ?? []), { step: target, actorId: actor.id, actorName: actor.name, at: p.updatedAt }];
    this.addAudit({ entityType: 'payment', entityId: p.id, action, actorId: actor.id, actorName: actor.name, storeId: p.storeId, summary: `${action} paiement ${p.id}` });
    this.save();
    return { ok: true, payment: clone(p) };
  }

  verifyPaymentByCashier(actor: PublicStaffUser, id: string) {
    return this.transitionPayment(actor, id, 'SUBMITTED', 'CASHIER_VERIFIED', 'cashierVerifiedById', 'payment.cashier_verified');
  }
  approvePaymentByAdmin(actor: PublicStaffUser, id: string) {
    return this.transitionPayment(actor, id, 'CASHIER_VERIFIED', 'ADMIN_APPROVED', 'adminApprovedById', 'payment.admin_approved');
  }
  approvePaymentByOwner(actor: PublicStaffUser, id: string) {
    return this.transitionPayment(actor, id, 'ADMIN_APPROVED', 'CONFIRMED', 'ownerApprovedById', 'payment.owner_approved');
  }

  /**
   * Direct confirmation of a manual Mobile Money proof by the store cashier or admin.
   * Synchronizes the linked order payment status (paid / partial) when orderId is present.
   */
  confirmManualPaymentRequest(
    actor: PublicStaffUser,
    id: string,
  ): { ok: true; payment: PaymentRequest; order?: Order } | { ok: false; error: string } {
    const p = this.paymentRequests.find((x) => x.id === id);
    if (!p) return { ok: false, error: 'Déclaration de paiement introuvable.' };
    if (actor.role !== 'SUPERADMIN' && !actor.storeIds.includes(p.storeId)) {
      return { ok: false, error: 'Accès refusé pour cette boutique.' };
    }
    if (p.status === 'CONFIRMED') return { ok: false, error: 'Ce paiement est déjà confirmé.' };
    if (p.status === 'REJECTED') return { ok: false, error: 'Impossible de confirmer un paiement déjà refusé.' };

    const now = new Date().toISOString();
    if (actor.role === 'CASHIER' && !p.cashierVerifiedById) {
      p.cashierVerifiedById = actor.id;
    } else if (actor.role === 'ADMIN' && !p.adminApprovedById) {
      p.adminApprovedById = actor.id;
    } else if (actor.role === 'SUPERADMIN' && !p.ownerApprovedById) {
      p.ownerApprovedById = actor.id;
    }
    p.confirmedById = actor.id;
    p.confirmedAt = now;
    p.status = 'CONFIRMED';
    p.updatedAt = now;
    p.history = [...(p.history ?? []), { step: 'CONFIRMED', actorId: actor.id, actorName: actor.name, at: now }];

    // Confirm all sibling declarations sharing the same orderId & idempotencyKey base
    // only when explicitly confirmed per store; always record PaymentRecord safely for this store.
    let updatedOrder: Order | undefined;
    if (p.orderId) {
      const order = this.orders.find((o) => o.id === p.orderId);
      if (order && order.paymentStatus !== 'paid' && order.status !== 'cancelled' && order.status !== 'refunded') {
        const payRes = this.confirmPayment({
          orderId: order.id,
          idempotencyKey: p.idempotencyKey ? `confirm-${p.idempotencyKey}-${p.storeId}` : `confirm-${p.id}`,
          method: p.method === 'CARD' ? 'card' : 'mobile_money',
          amount: p.amount,
          reference: p.reference,
        });
        if (payRes.ok) {
          updatedOrder = payRes.order;
          this.grantDigitalEntitlements(order);
        }
      } else if (order) {
        updatedOrder = clone(order);
      }
    }

    this.addAudit({
      entityType: 'payment',
      entityId: p.id,
      action: 'payment.confirmed',
      actorId: actor.id,
      actorName: actor.name,
      storeId: p.storeId,
      summary: `Confirmation manuelle ${p.method} ${p.amount} Ar réf ${p.reference}${p.orderNumber ? ` (${p.orderNumber})` : ''}`,
    });
    this.save();
    return { ok: true, payment: clone(p), order: updatedOrder };
  }

  rejectPayment(actor: PublicStaffUser, id: string, reason: string): { ok: true; payment: PaymentRequest } | { ok: false; error: string } {
    const p = this.paymentRequests.find((x) => x.id === id);
    if (!p) return { ok: false, error: 'Paiement introuvable.' };
    if (!actor.storeIds.includes(p.storeId) && actor.role !== 'SUPERADMIN') return { ok: false, error: 'Accès refusé.' };
    if (p.status === 'CONFIRMED' || p.status === 'REJECTED') return { ok: false, error: 'Paiement déjà finalisé.' };
    const cleanReason = String(reason ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim();
    if (!cleanReason) return { ok: false, error: 'Motif requis.' };
    p.status = 'REJECTED';
    p.rejectedById = actor.id;
    p.rejectReason = cleanReason.slice(0, 300);
    p.updatedAt = new Date().toISOString();
    p.history = [...(p.history ?? []), { step: 'REJECTED', actorId: actor.id, actorName: actor.name, at: p.updatedAt }];
    this.addAudit({ entityType: 'payment', entityId: p.id, action: 'payment.rejected', actorId: actor.id, actorName: actor.name, storeId: p.storeId, summary: `Rejet paiement ${p.id}: ${p.rejectReason}` });
    this.save();
    return { ok: true, payment: clone(p) };
  }

  // M14 — Panier global → commandes par boutique (checkout groupé, idempotent)
  confirmCheckout(input: {
    clientId: string;
    customerName: string;
    customerPhone: string;
    items: Array<{ storeId: string; productId: string; quantity: number }>;
    idempotencyKey?: string;
  }): { ok: true; group: CheckoutGroup; orders: Order[] } | { ok: false; error: string } {
    if (!input.items?.length) return { ok: false, error: 'Panier vide.' };
    if (input.idempotencyKey) {
      const existing = this.checkoutGroups.find((g) => g.idempotencyKey === input.idempotencyKey && g.clientId === input.clientId);
      if (existing) {
        const orders = this.orders.filter((o) => existing.orderIds.includes(o.id));
        return { ok: true, group: clone(existing), orders: orders.map((o) => clone(o)) };
      }
    }
    const byStore = new Map<string, Array<{ productId: string; quantity: number }>>();
    for (const it of input.items) {
      const arr = byStore.get(it.storeId) ?? [];
      arr.push({ productId: it.productId, quantity: it.quantity });
      byStore.set(it.storeId, arr);
    }
    const now = new Date().toISOString();
    const group: CheckoutGroup = {
      id: `chk-${crypto.randomUUID().slice(0, 8)}`,
      reference: `CHK-${Date.now().toString(36).toUpperCase()}`,
      clientId: input.clientId,
      idempotencyKey: input.idempotencyKey,
      orderIds: [],
      createdAt: now,
    };
    const created: Order[] = [];
    for (const [storeId, lines] of byStore) {
      const store = this.stores.find((s) => s.id === storeId);
      if (!store) continue;
      let total = 0;
      const items = lines.map((l) => {
        const p = this.products.find((x) => x.id === l.productId && x.storeId === storeId);
        const price = p?.promoPrice ?? p?.price ?? 0;
        total += price * l.quantity;
        return { productId: l.productId, name: p?.name ?? 'Produit', quantity: l.quantity, unitPrice: price } as never;
      });
      const order: Order = {
        id: `ord-${crypto.randomUUID().slice(0, 8)}`,
        orderNumber: `CMD-${Date.now().toString(36).toUpperCase()}-${storeId.slice(-4)}`,
        idempotencyKey: `${group.id}:${storeId}`,
        checkoutGroupId: group.id,
        boutiqueId: storeId,
        customerId: input.clientId,
        customerName: input.customerName,
        customerPhone: input.customerPhone,
        deliveryMethod: 'pickup',
        deliveryAddress: '',
        items,
        storeAllocations: [{ storeId, storeName: store.name, itemsCount: lines.length, subtotal: total }] as never,
        subtotalAmount: total,
        totalAmount: total,
        paymentStatus: 'unpaid',
        status: 'pending',
        createdAt: now,
      } as unknown as Order;
      this.orders.push(order);
      group.orderIds.push(order.id);
      created.push(clone(order));
    }
    this.checkoutGroups.push(group);
    this.addAudit({ entityType: 'order', entityId: group.id, action: 'checkout.confirmed', actorId: input.clientId, actorName: input.customerName, storeId: null, summary: `Checkout ${group.reference}: ${created.length} commande(s)` });
    this.save();
    return { ok: true, group: clone(group), orders: created };
  }

  listClientOrders(customerId: string): Order[] {
    return this.orders.filter((o) => o.customerId === customerId).sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? '')).map((o) => clone(o));
  }

  getPaymentMethods(storeId: string) {
    return this.paymentDestinations.filter((d) => d.storeId === storeId).map((d) => clone(d));
  }

  createPaymentAttempt(clientId: string, orderId: string, provider: string): { ok: true; attempt: PaymentAttempt } | { ok: false; error: string } {
    const order = this.orders.find((o) => o.id === orderId && o.customerId === clientId);
    if (!order) return { ok: false, error: 'Commande introuvable.' };
    if (order.paymentStatus === 'paid') return { ok: false, error: 'Commande déjà payée.' };
    const method = this.paymentDestinations.find((d) => d.storeId === order.boutiqueId && d.method === provider) ?? this.paymentDestinations.find((d) => d.storeId === order.boutiqueId);
    const now = new Date().toISOString();
    const attempt: PaymentAttempt = {
      id: `pat-${crypto.randomUUID().slice(0, 8)}`,
      orderId,
      boutiqueId: order.boutiqueId ?? '',
      provider,
      amount: order.totalAmount ?? 0,
      currency: 'Ar',
      beneficiary: method?.accountIdentifier ?? 'Bénéficiaire configuré par la boutique',
      status: 'INITIATED',
      createdAt: now,
      updatedAt: now,
    };
    this.paymentAttempts.push(attempt);
    this.save();
    return { ok: true, attempt: clone(attempt) };
  }

  declarePayment(clientId: string, attemptId: string, reference: string, evidence?: string): { ok: true; attempt: PaymentAttempt } | { ok: false; error: string } {
    const a = this.paymentAttempts.find((x) => x.id === attemptId);
    if (!a) return { ok: false, error: 'Tentative introuvable.' };
    const order = this.orders.find((o) => o.id === a.orderId);
    if (!order || order.customerId !== clientId) return { ok: false, error: 'Accès refusé.' };
    if (a.status === 'CONFIRMED') return { ok: false, error: 'Déjà confirmé.' };
    if (!reference.trim()) return { ok: false, error: 'Référence requise.' };
    a.reference = reference.trim().slice(0, 80);
    a.evidence = evidence?.slice(0, 160);
    a.status = 'DECLARED';
    a.updatedAt = new Date().toISOString();
    this.save();
    return { ok: true, attempt: clone(a) };
  }

  reviewPayment(actor: PublicStaffUser, attemptId: string, approve: boolean, motif: string): { ok: true; attempt: PaymentAttempt } | { ok: false; error: string } {
    const a = this.paymentAttempts.find((x) => x.id === attemptId);
    if (!a) return { ok: false, error: 'Tentative introuvable.' };
    if (actor.role !== 'SUPERADMIN' && !actor.storeIds.includes(a.boutiqueId)) return { ok: false, error: 'Accès refusé.' };
    if (a.status === 'CONFIRMED' || a.status === 'REJECTED') return { ok: false, error: 'Déjà traité.' };
    if (!approve && !motif.trim()) return { ok: false, error: 'Motif requis pour le refus.' };
    const order = this.orders.find((o) => o.id === a.orderId);
    if (approve) {
      a.status = 'CONFIRMED';
      if (order) {
        order.paymentStatus = 'paid';
        order.status = 'confirmed';
      }
      this.grantDigitalEntitlements(order);
    } else {
      a.status = 'REJECTED';
      a.rejectReason = motif.trim().slice(0, 300);
    }
    a.updatedAt = new Date().toISOString();
    this.addAudit({ entityType: 'payment', entityId: a.id, action: approve ? 'payment.confirmed' : 'payment.rejected', actorId: actor.id, actorName: actor.name, storeId: a.boutiqueId, summary: `Revue paiement ${a.id} ${approve ? 'confirmé' : 'refusé'}${motif ? ` — ${motif}` : ''}` });
    this.appendOutbox('payment.confirmed.v1', { attemptId: a.id, orderId: a.orderId, amount: a.amount });
    this.save();
    return { ok: true, attempt: clone(a) };
  }

  listPaymentReviews(storeId?: string): PaymentAttempt[] {
    return this.paymentAttempts.filter((a) => !storeId || a.boutiqueId === storeId).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((a) => clone(a));
  }

  private grantDigitalEntitlements(order?: Order): void {
    if (!order) return;
    for (const it of order.items) {
      const product = this.products.find((p) => p.id === (it as unknown as { productId?: string }).productId);
      if (!product || product.type !== 'digital') continue;
      const exists = this.digitalEntitlements.some((e) => e.orderId === order.id && e.productId === product.id && e.clientId === order.customerId);
      if (exists) continue;
      this.digitalEntitlements.push({
        id: `ent-${crypto.randomUUID().slice(0, 8)}`,
        clientId: order.customerId,
        boutiqueId: order.boutiqueId ?? product.storeId,
        productId: product.id,
        orderId: order.id,
        status: 'ACTIVE',
        grantedAt: new Date().toISOString(),
      });
      this.appendOutbox('digital.entitlement.granted.v1', { orderId: order.id, productId: product.id });
    }
  }

  // M03 — Bibliothèque numérique
  addDigitalAsset(actor: PublicStaffUser, input: { boutiqueId: string; productId: string; title: string; type: DigitalAsset['type']; fileName: string; mimeType: string; contentBase64: string }): { ok: true; asset: DigitalAsset } | { ok: false; error: string } {
    if (actor.role !== 'SUPERADMIN' && !actor.storeIds.includes(input.boutiqueId)) return { ok: false, error: 'Accès refusé.' };
    if (!input.contentBase64) return { ok: false, error: 'Fichier requis.' };
    const safe = this.fileSafety(input.mimeType, input.contentBase64);
    if (!safe.ok) return { ok: false, error: safe.error };
    const asset: DigitalAsset = {
      id: `dass-${crypto.randomUUID().slice(0, 8)}`,
      boutiqueId: input.boutiqueId,
      productId: input.productId,
      title: input.title || input.fileName,
      type: input.type,
      fileName: input.fileName,
      mimeType: input.mimeType || 'application/octet-stream',
      size: Math.floor((input.contentBase64.length * 3) / 4),
      contentBase64: input.contentBase64,
      createdAt: new Date().toISOString(),
    };
    this.digitalAssets.push(asset);
    this.save();
    return { ok: true, asset: clone(asset) };
  }

  listDigitalAssets(boutiqueId?: string): Array<Omit<DigitalAsset, 'contentBase64'>> {
    return this.digitalAssets.filter((a) => !boutiqueId || a.boutiqueId === boutiqueId).map((a) => { const { contentBase64: _o, ...m } = a; return clone(m); });
  }

  listClientLibrary(clientId: string): Array<{ entitlement: DigitalEntitlement; product?: Product; assets: Array<Omit<DigitalAsset, 'contentBase64'>> }> {
    return this.digitalEntitlements
      .filter((e) => e.clientId === clientId && e.status === 'ACTIVE')
      .map((e) => ({
        entitlement: clone(e),
        product: (() => { const p = this.products.find((x) => x.id === e.productId); return p ? clone(p) : undefined; })(),
        assets: this.digitalAssets.filter((a) => a.productId === e.productId).map((a) => { const { contentBase64: _o, ...m } = a; return clone(m); }),
      }));
  }

  getLibraryItem(clientId: string, entitlementId: string): { ok: true; entitlement: DigitalEntitlement; assets: Array<Omit<DigitalAsset, 'contentBase64'>>; progress: LearningProgress[] } | { ok: false; error: string; status: number } {
    const e = this.digitalEntitlements.find((x) => x.id === entitlementId && x.clientId === clientId && x.status === 'ACTIVE');
    if (!e) return { ok: false, error: 'Contenu introuvable.', status: 404 };
    return {
      ok: true,
      entitlement: clone(e),
      assets: this.digitalAssets.filter((a) => a.productId === e.productId).map((a) => { const { contentBase64: _o, ...m } = a; return clone(m); }),
      progress: this.learningProgress.filter((p) => p.entitlementId === entitlementId).map((p) => clone(p)),
    };
  }

  downloadDigitalAsset(clientId: string, assetId: string): { ok: true; asset: DigitalAsset } | { ok: false; error: string; status: number } {
    const asset = this.digitalAssets.find((a) => a.id === assetId);
    if (!asset) return { ok: false, error: 'Fichier introuvable.', status: 404 };
    const ent = this.digitalEntitlements.find((e) => e.clientId === clientId && e.productId === asset.productId && e.status === 'ACTIVE');
    if (!ent) return { ok: false, error: 'Achat confirmé requis pour télécharger.', status: 402 };
    return { ok: true, asset: clone(asset) };
  }

  updateLearningProgress(clientId: string, entitlementId: string, contentId: string, positionSeconds: number, completionPercent: number): LearningProgress {
    let p = this.learningProgress.find((x) => x.entitlementId === entitlementId && x.contentId === contentId);
    const now = new Date().toISOString();
    if (!p) {
      p = { entitlementId, contentId, positionSeconds, completionPercent, updatedAt: now };
      this.learningProgress.push(p);
    } else {
      p.positionSeconds = positionSeconds;
      p.completionPercent = completionPercent;
      p.updatedAt = now;
    }
    this.save();
    return clone(p);
  }

  // =========================================================================
  // LIVRAISON — suivi temps réel (livreur → client)
  // =========================================================================
  private haversineKm(aLat: number, aLng: number, bLat: number, bLng: number): number {
    const R = 6371;
    const dLat = ((bLat - aLat) * Math.PI) / 180;
    const dLng = ((bLng - aLng) * Math.PI) / 180;
    const s = Math.sin(dLat / 2) ** 2 + Math.cos((aLat * Math.PI) / 180) * Math.cos((bLat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
    return Math.round(R * 2 * Math.atan2(Math.sqrt(s), Math.sqrt(1 - s)) * 10) / 10;
  }

  createDelivery(actor: PublicStaffUser, input: { orderId: string; livreurId: string }): { ok: true; delivery: Delivery } | { ok: false; error: string } {
    const order = this.orders.find((o) => o.id === input.orderId);
    if (!order) return { ok: false, error: 'Commande introuvable.' };
    const livreur = this.staffUsers.find((u) => u.id === input.livreurId && u.role === 'LIVREUR');
    if (!livreur) return { ok: false, error: 'Livreur introuvable.' };
    const storeId = order.pickupStoreId ?? order.storeAllocations[0]?.storeId ?? '';
    const now = new Date().toISOString();
    const delivery: Delivery = {
      id: `dlv-${crypto.randomUUID().slice(0, 8)}`,
      orderId: order.id,
      storeId,
      livreurId: livreur.id,
      livreurName: livreur.name,
      status: 'PENDING',
      createdAt: now,
      updatedAt: now,
    };
    this.deliveries.push(delivery);
    this.addAudit({ entityType: 'order', entityId: order.id, action: 'delivery.created', actorId: actor.id, actorName: actor.name, storeId: storeId || null, summary: `Livraison assignée à ${livreur.name}` });
    this.save();
    return { ok: true, delivery: clone(delivery) };
  }

  updateDeliveryLocation(actor: PublicStaffUser, id: string, lat: number, lng: number, etaMinutes?: number): { ok: true; delivery: Delivery } | { ok: false; error: string } {
    const d = this.deliveries.find((x) => x.id === id);
    if (!d) return { ok: false, error: 'Livraison introuvable.' };
    if (actor.role !== 'SUPERADMIN' && d.livreurId !== actor.id) return { ok: false, error: 'Accès refusé.' };
    d.lat = lat;
    d.lng = lng;
    if (typeof etaMinutes === 'number' && etaMinutes >= 0) d.etaMinutes = Math.round(etaMinutes);
    d.status = d.status === 'PENDING' ? 'IN_TRANSIT' : d.status;
    d.updatedAt = new Date().toISOString();
    this.save();
    return { ok: true, delivery: clone(d) };
  }

  setDeliveryStatus(actor: PublicStaffUser, id: string, status: Delivery['status']): { ok: true; delivery: Delivery } | { ok: false; error: string } {
    const d = this.deliveries.find((x) => x.id === id);
    if (!d) return { ok: false, error: 'Livraison introuvable.' };
    if (actor.role !== 'SUPERADMIN' && d.livreurId !== actor.id) return { ok: false, error: 'Accès refusé.' };
    d.status = status;
    d.updatedAt = new Date().toISOString();
    this.save();
    return { ok: true, delivery: clone(d) };
  }

  listDeliveries(storeId?: string): Delivery[] {
    return this.deliveries.filter((d) => !storeId || d.storeId === storeId).map((d) => clone(d));
  }

  listClientDeliveries(customerId: string): Delivery[] {
    const orderIds = new Set(this.orders.filter((o) => o.customerId === customerId).map((o) => o.id));
    return this.deliveries.filter((d) => orderIds.has(d.orderId)).map((d) => clone(d));
  }

  trackDelivery(customerId: string, orderId: string): { ok: true; delivery: Delivery; distanceKm: number | null } | { ok: false; error: string; status: number } {
    const order = this.orders.find((o) => o.id === orderId && o.customerId === customerId);
    if (!order) return { ok: false, error: 'Commande introuvable.', status: 404 };
    const d = this.deliveries.find((x) => x.orderId === orderId);
    if (!d) return { ok: false, error: 'Livraison non assignée.', status: 404 };
    let distanceKm: number | null = null;
    const store = this.stores.find((s) => s.id === d.storeId);
    if (d.lat != null && d.lng != null && store?.lat != null && store?.lng != null) {
      distanceKm = this.haversineKm(d.lat, d.lng, store.lat, store.lng);
    }
    return { ok: true, delivery: clone(d), distanceKm };
  }

  // Anti-brute-force (verrouillage temporaire par identité+IP)
  isLoginLocked(key: string): boolean {
    const e = this.loginAttempts.get(key);
    return !!e?.lockedUntil && new Date(e.lockedUntil).getTime() > Date.now();
  }
  registerFailedLogin(key: string): void {
    const e = this.loginAttempts.get(key) ?? { count: 0 };
    e.count += 1;
    if (e.count >= 20) e.lockedUntil = new Date(Date.now() + 15 * 60 * 1000).toISOString();
    this.loginAttempts.set(key, e);
  }
  clearLoginAttempts(key: string): void {
    this.loginAttempts.delete(key);
  }

  createInvoice(input: { storeId: string; storeName: string; customerName?: string; planLabel: string; amount: number; period: string; taxRate?: number }): SaaSInvoice {
    const subtotal = Math.max(0, Math.round(input.amount));
    const tax = Math.round(subtotal * (input.taxRate ?? 0));
    const now = new Date();
    const due = new Date(now);
    due.setDate(due.getDate() + 15);
    const invoice: SaaSInvoice = {
      id: `inv-${crypto.randomUUID().slice(0, 8)}`,
      number: `FAC-${now.getFullYear()}-${String(this.saasInvoices.length + 1).padStart(4, '0')}`,
      storeId: input.storeId,
      storeName: input.storeName,
      customerName: input.customerName,
      period: input.period,
      lines: [{ label: `Abonnement ${input.planLabel}`, amount: subtotal }],
      subtotal,
      tax,
      total: subtotal + tax,
      currency: 'Ar',
      status: 'EMISE',
      issuedAt: now.toISOString(),
      dueAt: due.toISOString(),
    };
    this.saasInvoices.push(invoice);
    this.appendOutbox('invoice.issued.v1', { invoiceId: invoice.id, storeId: invoice.storeId, total: invoice.total });
    this.save();
    return clone(invoice);
  }

  listInvoices(storeId?: string): SaaSInvoice[] {
    return this.saasInvoices
      .filter((i) => !storeId || i.storeId === storeId)
      .sort((a, b) => b.issuedAt.localeCompare(a.issuedAt))
      .map((i) => clone(i));
  }

  getInvoice(id: string): SaaSInvoice | undefined {
    const inv = this.saasInvoices.find((i) => i.id === id);
    return inv ? clone(inv) : undefined;
  }

  payInvoice(
    actor: PublicStaffUser,
    invoiceId: string,
    input: { amount: number; method?: string; reference?: string; idempotencyKey?: string },
  ): { ok: true; payment: SaaSPayment; invoice: SaaSInvoice } | { ok: false; error: string } {
    const inv = this.saasInvoices.find((i) => i.id === invoiceId);
    if (!inv) return { ok: false, error: 'Facture introuvable.' };
    if (inv.status === 'PAYEE') return { ok: false, error: 'Facture déjà soldée.' };
    const key = input.idempotencyKey?.trim();
    if (key) {
      const existing = this.saasPayments.find((p) => p.idempotencyKey === key && p.invoiceId === invoiceId);
      if (existing) return { ok: true, payment: clone(existing), invoice: clone(inv) };
    }
    const paid = this.saasPayments.filter((p) => p.invoiceId === invoiceId && p.status === 'CONFIRME').reduce((s, p) => s + p.amount, 0);
    const due = inv.total - paid;
    const amount = Math.min(Math.max(0, Math.round(input.amount)), due);
    if (amount <= 0) return { ok: false, error: 'Montant invalide.' };
    const payment: SaaSPayment = {
      id: `pay-${crypto.randomUUID().slice(0, 8)}`,
      invoiceId,
      storeId: inv.storeId,
      amount,
      currency: inv.currency,
      method: (input.method ?? 'manual').slice(0, 40),
      reference: (input.reference ?? `REF-${crypto.randomUUID().slice(0, 6)}`).slice(0, 80),
      status: 'CONFIRME',
      idempotencyKey: key,
      createdAt: new Date().toISOString(),
    };
    this.saasPayments.push(payment);
    const newPaid = paid + amount;
    inv.status = newPaid >= inv.total ? 'PAYEE' : 'PARTIELLEMENT_PAYEE';
    this.addAudit({ entityType: 'payment', entityId: payment.id, action: 'subscription.payment.confirmed', actorId: actor.id, actorName: actor.name, storeId: inv.storeId, summary: `Paiement ${amount} Ar facture ${inv.number}` });
    this.appendOutbox('payment.confirmed.v1', { paymentId: payment.id, invoiceId, amount });
    this.save();
    return { ok: true, payment: clone(payment), invoice: clone(inv) };
  }

  addCreditNote(actor: PublicStaffUser, invoiceId: string, amount: number, reason: string): { ok: true; credit: CreditNote } | { ok: false; error: string } {
    const inv = this.saasInvoices.find((i) => i.id === invoiceId);
    if (!inv) return { ok: false, error: 'Facture introuvable.' };
    const value = Math.max(0, Math.round(amount));
    if (value <= 0 || value > inv.total) return { ok: false, error: 'Montant d’avoir invalide.' };
    if (!reason.trim()) return { ok: false, error: 'Motif requis.' };
    const credit: CreditNote = { id: `cn-${crypto.randomUUID().slice(0, 8)}`, invoiceId, storeId: inv.storeId, amount: value, reason: reason.trim().slice(0, 300), createdAt: new Date().toISOString() };
    this.creditNotes.push(credit);
    inv.status = 'ANNULEE_PAR_AVOIR';
    this.addAudit({ entityType: 'payment', entityId: credit.id, action: 'subscription.credit_note.created', actorId: actor.id, actorName: actor.name, storeId: inv.storeId, summary: `Avoir ${value} Ar facture ${inv.number} — ${reason}` });
    this.appendOutbox('credit_note.created.v1', { creditId: credit.id, invoiceId, amount: value });
    this.save();
    return { ok: true, credit: clone(credit) };
  }

  listPayments(storeId?: string): SaaSPayment[] {
    return this.saasPayments.filter((p) => !storeId || p.storeId === storeId).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((p) => clone(p));
  }

  listCreditNotes(storeId?: string): CreditNote[] {
    return this.creditNotes.filter((c) => !storeId || c.storeId === storeId).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((c) => clone(c));
  }

  listPromotions(): Promotion[] {
    return this.promotions.map((p) => clone(p));
  }

  upsertPromotion(actor: PublicStaffUser, input: { code: string; percent: number; active?: boolean; expiresAt?: string }): { ok: true; promotion: Promotion } | { ok: false; error: string } {
    const code = input.code.trim().toUpperCase().slice(0, 30);
    if (!code) return { ok: false, error: 'Code requis.' };
    const percent = Math.min(100, Math.max(0, Math.round(input.percent)));
    let promo = this.promotions.find((p) => p.code === code);
    if (promo) {
      promo.percent = percent;
      promo.active = input.active ?? promo.active;
      promo.expiresAt = input.expiresAt;
    } else {
      promo = { id: `promo-${crypto.randomUUID().slice(0, 8)}`, code, percent, active: input.active ?? true, expiresAt: input.expiresAt, createdAt: new Date().toISOString() };
      this.promotions.push(promo);
    }
    this.addAudit({ entityType: 'promotion', entityId: promo.id, action: 'subscription.promotion.upserted', actorId: actor.id, actorName: actor.name, storeId: null, summary: `Promotion ${code} -${percent}%` });
    this.save();
    return { ok: true, promotion: clone(promo) };
  }

  consolidatedInvoices(exploitantId: string): { exploitantId: string; boutiques: string[]; invoices: SaaSInvoice[]; total: number } {
    const exploitant = this.exploitants.find((e) => e.id === exploitantId);
    const storeIds = exploitant ? this.stores.filter((s) => s.organizationId === exploitantId).map((s) => s.id) : [];
    const invoices = this.saasInvoices.filter((i) => storeIds.includes(i.storeId));
    return { exploitantId, boutiques: storeIds, invoices: invoices.map((i) => clone(i)), total: invoices.reduce((s, i) => s + i.total, 0) };
  }

  // M03 — Webhook signé HMAC + inbox anti-rejeu
  handleBillingWebhook(
    provider: string,
    eventId: string,
    signature: string,
    rawBody: string,
    secret: string,
  ): { ok: true; duplicate?: boolean; invoice?: SaaSInvoice } | { ok: false; error: string } {
    const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
    const a = Buffer.from(expected);
    const b = Buffer.from(signature || '');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return { ok: false, error: 'Signature invalide.' };
    }
    if (this.billingInbox.some((e) => e.provider === provider && e.eventId === eventId)) {
      return { ok: true, duplicate: true };
    }
    let payload: { invoiceId?: string; amount?: number; reference?: string };
    try {
      payload = JSON.parse(rawBody);
    } catch {
      return { ok: false, error: 'Payload invalide.' };
    }
    const invoiceId = String(payload.invoiceId ?? '');
    const amount = Number(payload.amount ?? 0);
    const actor = this.staffUsers.find((u) => u.role === 'SUPERADMIN' && u.active);
    if (!actor || !invoiceId || amount <= 0) {
      this.billingInbox.push({ id: `inbox-${crypto.randomUUID().slice(0, 8)}`, provider, eventId, payloadHash: this.hashToken(rawBody), status: 'IGNORED', createdAt: new Date().toISOString() });
      this.save();
      return { ok: false, error: 'Événement ignoré.' };
    }
    const pub = sanitizeUser(actor);
    const result = this.payInvoice(pub, invoiceId, { amount, method: provider, reference: payload.reference ?? eventId, idempotencyKey: `${provider}:${eventId}` });
    this.billingInbox.push({ id: `inbox-${crypto.randomUUID().slice(0, 8)}`, provider, eventId, payloadHash: this.hashToken(rawBody), status: 'PROCESSED', createdAt: new Date().toISOString() });
    if (this.billingInbox.length > 2000) this.billingInbox.splice(0, this.billingInbox.length - 2000);
    this.save();
    if (!result.ok) return { ok: false, error: result.error };
    return { ok: true, invoice: result.invoice };
  }

  // M05 — Import / export personnel
  importPersonnel(
    actor: PublicStaffUser,
    rows: Array<{ name?: string; email?: string; role?: string }>,
    commit: boolean,
  ): { ok: true; valid: number; errors: string[]; created: number } | { ok: false; error: string } {
    if (actor.role !== 'ADMIN') {
      return { ok: false, error: 'Seul un administrateur de boutique peut importer ses employés.' };
    }
    const errors: string[] = [];
    let valid = 0;
    let created = 0;
    const validRoles = ['MANAGER', 'CASHIER'];
    rows.forEach((r, idx) => {
      const email = (r.email ?? '').trim().toLowerCase();
      if (!r.name?.trim() || !email.includes('@')) {
        errors.push(`Ligne ${idx + 1}: nom/email invalide.`);
        return;
      }
      if (this.staffUsers.some((u) => u.email.toLowerCase() === email)) {
        errors.push(`Ligne ${idx + 1}: email déjà utilisé.`);
        return;
      }
      const role = r.role?.trim() || 'CASHIER';
      if (!validRoles.includes(role)) {
        errors.push(`Ligne ${idx + 1}: rôle invalide (MANAGER ou CASHIER attendu).`);
        return;
      }
      valid += 1;
      if (commit) {
        const staffRole = role as StaffRole;
        this.staffUsers.push({
          id: `usr-${crypto.randomUUID().slice(0, 8)}`,
          name: r.name!.trim().slice(0, 120),
          email,
          role: staffRole,
          storeIds: actor.storeIds.slice(0, 1),
          permissions: ROLE_PERMISSIONS[staffRole],
          active: true,
          passwordHash: hashPassword(crypto.randomUUID()),
        });
        created += 1;
      }
    });
    if (commit && created > 0) {
      this.addAudit({ entityType: 'user', entityId: actor.id, action: 'personnel.import', actorId: actor.id, actorName: actor.name, storeId: null, summary: `Import personnel: ${created} créé(s)` });
      this.save();
    }
    return { ok: true, valid, errors, created };
  }

  exportPersonnel(storeId?: string): Array<{ name: string; email: string; role: string; active: boolean }> {
    return this.staffUsers
      .filter((u) => !storeId || u.storeIds.includes(storeId))
      .map((u) => ({ name: u.name, email: u.email, role: u.role, active: u.active }));
  }

  upsertSubscription(
    actor: PublicStaffUser,
    input: {
      id?: string;
      storeId: string;
      plan: SubscriptionPlan;
      monthlyFee?: number;
      annualFee?: number;
      status?: SubscriptionStatus;
      renewalDate?: string;
      trialEndsAt?: string;
      quotaUsers?: number;
      quotaProducts?: number | null;
      quotaSales?: number | null;
      billingNote?: string;
    },
  ): { ok: true; subscription: SubscriptionRecord } | { ok: false; error: string } {
    if (actor.role !== 'SUPERADMIN') {
      return { ok: false, error: 'Réservé au superadmin.' };
    }
    const store = this.stores.find((s) => s.id === String(input.storeId ?? '').trim());
    if (!store) return { ok: false, error: 'Boutique introuvable.' };
    const catalog = getSubscriptionPlanCatalog(input.plan);
    const plan = VALID_SUBSCRIPTION_PLANS.includes(input.plan) ? input.plan : 'trial';
    const monthlyFee = Math.max(0, Math.round(Number(input.monthlyFee ?? catalog?.monthlyFee ?? 0)));
    const annualFee = Math.max(0, Math.round(Number(input.annualFee ?? catalog?.annualFee ?? 0)));
    const status =
      input.status && VALID_SUBSCRIPTION_STATUSES.includes(input.status)
        ? input.status
        : plan === 'trial'
          ? 'trial'
          : 'active';
    const renewalDate = String(input.renewalDate ?? '').trim() || new Date(Date.now() + 30 * 86400 * 1000).toISOString().slice(0, 10);
    const trialEndsAt = input.trialEndsAt ?? (plan === 'trial' ? new Date(Date.now() + 30 * 86400 * 1000).toISOString() : undefined);
    const now = new Date().toISOString();

    if (input.id) {
      const existing = this.subscriptions.find((s) => s.id === input.id);
      if (!existing) return { ok: false, error: 'Abonnement introuvable.' };
      existing.storeId = store.id;
      existing.storeName = store.name;
      existing.plan = plan;
      existing.monthlyFee = monthlyFee;
      existing.annualFee = annualFee;
      existing.status = status;
      existing.renewalDate = renewalDate;
      existing.trialEndsAt = trialEndsAt;
      existing.quotaUsers = input.quotaUsers ?? catalog?.quotaUsers ?? 0;
      existing.quotaProducts = input.quotaProducts ?? catalog?.quotaProducts ?? null;
      existing.quotaSales = input.quotaSales ?? catalog?.quotaSales ?? null;
      existing.billingNote = input.billingNote ? String(input.billingNote).trim().slice(0, 240) : undefined;
      existing.updatedAt = now;
      this.addAudit({
        entityType: 'store',
        entityId: existing.id,
        action: 'subscription.update',
        actorId: actor.id,
        actorName: actor.name,
        storeId: store.id,
        summary: `Mise à jour abonnement ${store.name} (${plan}, ${status})`,
      });
      this.save();
      return { ok: true, subscription: clone(existing) };
    }

    const existing = this.subscriptions.find((s) => s.storeId === store.id);
    if (existing) {
      return { ok: false, error: 'Un abonnement existe déjà pour cette boutique.' };
    }
    const subscription: SubscriptionRecord = {
      id: `sub-${crypto.randomUUID().slice(0, 8)}`,
      storeId: store.id,
      storeName: store.name,
      plan,
      monthlyFee,
      annualFee,
      status,
      renewalDate,
      trialEndsAt,
      quotaUsers: input.quotaUsers ?? catalog?.quotaUsers ?? 0,
      quotaProducts: input.quotaProducts ?? catalog?.quotaProducts ?? null,
      quotaSales: input.quotaSales ?? catalog?.quotaSales ?? null,
      billingNote: input.billingNote ? String(input.billingNote).trim().slice(0, 240) : undefined,
      createdAt: now,
      updatedAt: now,
    };
    this.subscriptions.unshift(subscription);
    this.addAudit({
      entityType: 'store',
      entityId: subscription.id,
      action: 'subscription.create',
      actorId: actor.id,
      actorName: actor.name,
      storeId: store.id,
      summary: `Création abonnement ${store.name} (${plan})`,
    });
    this.save();
    return { ok: true, subscription: clone(subscription) };
  }

  refundOrder(actor: PublicStaffUser, orderId: string, reason: string): { ok: true; order: Order } | { ok: false; error: string } {
    const order = this.orders.find((o) => o.id === orderId);
    if (!order) return { ok: false, error: 'Commande introuvable.' };
    if (
      actor.role !== 'SUPERADMIN' &&
      !order.storeAllocations.some((alloc) => canAccessStore(actor, alloc.storeId))
    ) {
      return { ok: false, error: 'Boutique non autorisée pour cette commande.' };
    }
    if (order.status === 'refunded') return { ok: false, error: 'Commande déjà remboursée.' };

    // Return stock for physical items
    for (const item of order.items) {
      const prod = this.products.find((p) => p.id === item.productId);
      if (prod?.type === 'physical') {
        const stk = this.stock.find((s) => s.variantId === item.variantId);
        if (stk) {
          stk.available += item.quantity;
          if (stk.reserved >= item.quantity) stk.reserved -= item.quantity;
        }
      }
    }

    order.status = 'refunded';
    order.paymentStatus = 'refunded';
    for (const alloc of order.storeAllocations) {
      alloc.status = 'refunded';
    }

    this.reverseLoyaltyPointsForOrder(order, 'Commande remboursée');

    this.payments.unshift({
      id: `pay-ref-${crypto.randomUUID().slice(0, 8)}`,
      orderId: order.id,
      idempotencyKey: `refund-${order.id}`,
      method: 'cash',
      amount: -order.totalAmount,
      status: 'refunded',
      reference: reason || `AVOIR-${order.orderNumber}`,
      createdAt: new Date().toISOString(),
    });

    this.bumpVersion();
    this.addAudit({
      entityType: 'order',
      entityId: order.id,
      action: 'refund',
      actorId: actor.id,
      actorName: actor.name,
      storeId: order.storeAllocations[0]?.storeId ?? null,
      summary: `Remboursement / avoir sur ${order.orderNumber} (${reason || 'Retour client'})`,
    });
    this.save();

    return { ok: true, order: clone(order) };
  }

  listReturnRequests(actor: PublicStaffUser): ReturnRequest[] {
    return this.returnRequests
      .filter((request) => {
        const order = this.orders.find((candidate) => candidate.id === request.orderId);
        return Boolean(order && (actor.role === 'SUPERADMIN' || order.storeAllocations.some((allocation) => canAccessStore(actor, allocation.storeId))));
      })
      .map((request) => clone(request));
  }

  decideReturnRequest(
    actor: PublicStaffUser,
    requestId: string,
    decision: 'approved' | 'rejected',
    reason: string,
  ): { ok: true; returnRequest: ReturnRequest } | { ok: false; error: string } {
    const request = this.returnRequests.find((candidate) => candidate.id === requestId);
    const order = request && this.orders.find((candidate) => candidate.id === request.orderId);
    if (!request || !order) return { ok: false, error: 'Demande de retour introuvable.' };
    if (actor.role !== 'SUPERADMIN' && !order.storeAllocations.some((allocation) => canAccessStore(actor, allocation.storeId))) {
      return { ok: false, error: 'Boutique non autorisée pour ce retour.' };
    }
    if (request.status !== 'requested') return { ok: false, error: 'Cette demande a déjà été traitée.' };

    request.status = decision;
    request.decidedAt = new Date().toISOString();
    request.decidedById = actor.id;
    request.decisionReason = reason.slice(0, 500);
    this.addAudit({
      entityType: 'order', entityId: order.id, action: `return.${decision}`, actorId: actor.id, actorName: actor.name,
      storeId: order.storeAllocations[0]?.storeId ?? null, summary: `Retour ${decision} pour ${order.orderNumber}`,
    });
    this.save();
    return { ok: true, returnRequest: clone(request) };
  }

  refundReturnRequest(actor: PublicStaffUser, requestId: string, reason: string): { ok: true; order: Order } | { ok: false; error: string } {
    const request = this.returnRequests.find((candidate) => candidate.id === requestId);
    if (!request) return { ok: false, error: 'Demande de retour introuvable.' };
    if (request.status !== 'approved') return { ok: false, error: 'Le retour doit être approuvé avant remboursement.' };
    if (request.shipmentId && !request.returnReceivedAt) return { ok: false, error: 'Le colis retourné doit être réceptionné avant remboursement.' };
    const result = this.refundOrder(actor, request.orderId, reason);
    if (!result.ok) return result;
    request.status = 'refunded';
    request.decidedAt = new Date().toISOString();
    request.decidedById = actor.id;
    request.decisionReason = reason.slice(0, 500);
    this.save();
    return result;
  }

  markReturnShipmentReceived(actor: PublicStaffUser, requestId: string): { ok: true; returnRequest: ReturnRequest } | { ok: false; error: string } {
    const request = this.returnRequests.find((candidate) => candidate.id === requestId);
    const order = request && this.orders.find((candidate) => candidate.id === request.orderId);
    if (!request || !order) return { ok: false, error: 'Demande de retour introuvable.' };
    if (actor.role !== 'SUPERADMIN' && !order.storeAllocations.some((allocation) => canAccessStore(actor, allocation.storeId))) return { ok: false, error: 'Boutique non autorisée pour ce retour.' };
    if (!request.shipmentId) return { ok: false, error: 'Ce retour n’est lié à aucune expédition.' };
    if (request.returnReceivedAt) return { ok: false, error: 'Le colis retourné est déjà réceptionné.' };
    request.returnReceivedAt = new Date().toISOString();
    request.returnReceivedById = actor.id;
    this.addAudit({ entityType: 'shipment', entityId: request.shipmentId, action: 'return.received', actorId: actor.id, actorName: actor.name, storeId: order.storeAllocations[0]?.storeId ?? null, summary: `Retour ${request.orderNumber} réceptionné` });
    this.save();
    return { ok: true, returnRequest: clone(request) };
  }

  private findClientAccountForOrder(order: Order): ClientAccount | undefined {
    return this.clientAccounts.find(
      (c) =>
        (order.customerId && order.customerId !== 'cust-guest' && c.customerId === order.customerId) ||
        (order.customerEmail && c.email && c.email.toLowerCase() === order.customerEmail.toLowerCase()),
    );
  }

  awardLoyaltyPointsForOrder(order: Order, reasonLabel = 'Achat validé', createdAtOverride?: string): number {
    if (order.status === 'cancelled' || order.status === 'refunded') return 0;
    const cli = this.findClientAccountForOrder(order);
    if (!cli) return 0;

    const alreadyAwarded = this.loyaltyTransactions.some(
      (t) => t.orderId === order.id && t.type === 'earn',
    );
    if (alreadyAwarded) return 0;

    const points = calculateLoyaltyPointsForAmount(order.totalAmount);
    if (points <= 0) return 0;

    cli.loyaltyPoints = Math.max(0, Math.round(cli.loyaltyPoints ?? 0)) + points;
    const tx: LoyaltyTransaction = {
      id: `loy-${crypto.randomUUID().slice(0, 8)}`,
      clientId: cli.id,
      orderId: order.id,
      orderNumber: order.orderNumber,
      amountAr: order.totalAmount,
      points,
      type: 'earn',
      description: `${reasonLabel} · Commande ${order.orderNumber}`,
      createdAt: createdAtOverride ?? new Date().toISOString(),
    };
    this.loyaltyTransactions.unshift(tx);
    return points;
  }

  reverseLoyaltyPointsForOrder(order: Order, reasonLabel = 'Commande annulée'): number {
    const earnTx = this.loyaltyTransactions.find(
      (t) => t.orderId === order.id && t.type === 'earn',
    );
    if (!earnTx) return 0;

    const alreadyReversed = this.loyaltyTransactions.some(
      (t) => t.orderId === order.id && t.type === 'reversal',
    );
    if (alreadyReversed) return 0;

    const cli = this.clientAccounts.find((c) => c.id === earnTx.clientId);
    if (!cli) return 0;

    cli.loyaltyPoints = Math.max(0, Math.round(cli.loyaltyPoints ?? 0) - earnTx.points);
    this.loyaltyTransactions.unshift({
      id: `loy-${crypto.randomUUID().slice(0, 8)}`,
      clientId: cli.id,
      orderId: order.id,
      orderNumber: order.orderNumber,
      amountAr: order.totalAmount,
      points: -earnTx.points,
      type: 'reversal',
      description: `${reasonLabel} · Commande ${order.orderNumber}`,
      createdAt: new Date().toISOString(),
    });
    return earnTx.points;
  }

  private reconcileLoyaltyPoints(): boolean {
    let changed = false;
    for (const cli of this.clientAccounts) {
      if (typeof cli.loyaltyPoints !== 'number' || !Number.isFinite(cli.loyaltyPoints)) {
        cli.loyaltyPoints = 0;
        changed = true;
      }
    }
    for (const order of this.orders) {
      if (
        (order.paymentStatus === 'paid' || order.status === 'completed') &&
        order.status !== 'cancelled' &&
        order.status !== 'refunded'
      ) {
        const awarded = this.awardLoyaltyPointsForOrder(order, 'Achat validé', order.createdAt);
        if (awarded > 0) {
          changed = true;
        }
      }
    }
    return changed;
  }

  getClientLoyaltySummary(clientId: string): {
    loyaltyPoints: number;
    tier: ReturnType<typeof getLoyaltyTierInfo>['tier'];
    nextTier: ReturnType<typeof getLoyaltyTierInfo>['nextTier'];
    nextThreshold: number | null;
    progressPercent: number;
    rateArPerPoint: number;
    transactions: LoyaltyTransaction[];
  } {
    const account = this.clientAccounts.find((c) => c.id === clientId);
    const loyaltyPoints = Math.max(0, Math.round(account?.loyaltyPoints ?? 0));
    const tierInfo = getLoyaltyTierInfo(loyaltyPoints);
    const transactions = this.loyaltyTransactions
      .filter((t) => t.clientId === clientId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return {
      loyaltyPoints,
      ...tierInfo,
      rateArPerPoint: LOYALTY_RATE_AR_PER_POINT,
      transactions: clone(transactions),
    };
  }

  findCustomerDuplicates(): { primary: Customer; duplicate: Customer; reason: string }[] {
    const pairs: { primary: Customer; duplicate: Customer; reason: string }[] = [];
    for (let i = 0; i < this.customers.length; i++) {
      for (let j = i + 1; j < this.customers.length; j++) {
        const a = this.customers[i];
        const b = this.customers[j];
        if (a.status === 'archived' || b.status === 'archived') continue;
        const phoneA = a.phone.replace(/\s+/g, '');
        const phoneB = b.phone.replace(/\s+/g, '');
        if ((phoneA && phoneA === phoneB) || (a.email && a.email.toLowerCase() === b.email.toLowerCase())) {
          pairs.push({
            primary: sanitizeCustomer(a),
            duplicate: sanitizeCustomer(b),
            reason: phoneA === phoneB ? 'Téléphone identique' : 'Email identique',
          });
        } else if (normalizeSearchText(a.name) === normalizeSearchText(b.name)) {
          pairs.push({
            primary: sanitizeCustomer(a),
            duplicate: sanitizeCustomer(b),
            reason: 'Nom identique',
          });
        }
      }
    }
    return pairs;
  }

  mergeCustomers(
    actor: PublicStaffUser,
    primaryId: string,
    duplicateId: string,
  ): { ok: true; customer: Customer } | { ok: false; error: string } {
    if (primaryId === duplicateId) return { ok: false, error: 'Impossible de fusionner un client avec lui-même.' };
    const primary = this.customers.find((c) => c.id === primaryId);
    const duplicate = this.customers.find((c) => c.id === duplicateId);
    if (!primary || !duplicate) return { ok: false, error: 'Client introuvable.' };

    primary.addresses = [...primary.addresses, ...duplicate.addresses];
    primary.storeIds = Array.from(new Set([...primary.storeIds, ...duplicate.storeIds]));
    primary.totalSpent += duplicate.totalSpent;
    primary.orderCount += duplicate.orderCount;
    primary.notes = [primary.notes, duplicate.notes].filter(Boolean).join(' | ');

    for (const order of this.orders) {
      if (order.customerId === duplicate.id) {
        order.customerId = primary.id;
      }
    }
    duplicate.status = 'archived';

    this.addAudit({
      entityType: 'customer',
      entityId: primary.id,
      action: 'merge',
      actorId: actor.id,
      actorName: actor.name,
      storeId: null,
      summary: `Fusion du client ${duplicate.name} vers ${primary.name}`,
    });
    this.save();

    return { ok: true, customer: sanitizeCustomer(primary) };
  }

  private seedHybridB2BAndAfterSales(): void {
    const laptop = this.products.find((p) => p.storeId === 'store-technova')!;
    const router = this.products.find((p) => p.storeId === 'store-infoconnect')!;

    this.b2bRfqs = [
      {
        id: 'rfq-seed-001',
        rfqNumber: 'RFQ-2026-001',
        clientId: 'cli-001',
        customerId: 'cust-001',
        companyOrName: 'Cabinet Horizon Conseil SARL',
        contact: 'andry.rakoto@example.mg · +261 34 12 456 78',
        productId: laptop.id,
        productName: laptop.name,
        categoryName: 'Matériel Informatique',
        quantity: 12,
        specifications: '16 Go RAM min, SSD 512 Go NVMe, clavier AZERTY FR, facture TVA 20% requise.',
        targetBudget: 24000000,
        desiredLeadTimeDays: 5,
        deliveryLocation: 'Antananarivo — Ivandry',
        frequency: 'trimestrielle',
        attachmentName: 'cahier-charges-postes-2026.pdf',
        status: 'quoted',
        offers: [
          {
            id: 'off-b2b-1',
            rfqId: 'rfq-seed-001',
            storeId: 'store-technova',
            storeName: 'TechNova Informatique',
            unitPrice: Math.round(laptop.price * 0.86),
            moq: 10,
            leadTimeDays: 3,
            shippingFee: 0,
            warranty: 'Garantie sur site 24 mois + prêt matériel de secours',
            paymentTerms: 'Acompte 30% + solde à la livraison (Virement / MVola Pro)',
            validUntil: '2026-12-31',
            note: 'Remise volume appliquée sur lot de 12 unités avec préparation Windows/Linux incluse.',
            status: 'proposed',
            createdAt: '2026-03-20T09:00:00.000Z',
          },
          {
            id: 'off-b2b-2',
            rfqId: 'rfq-seed-001',
            storeId: 'store-infoconnect',
            storeName: 'InfoConnect Tana',
            unitPrice: Math.round(laptop.price * 0.89),
            moq: 5,
            leadTimeDays: 2,
            shippingFee: 25000,
            warranty: 'Garantie atelier 24 mois',
            paymentTerms: '50% commande / 50% réception sous facture TVA',
            validUntil: '2026-12-20',
            note: 'Stock immédiat à Behoririka, livraison sous 48h possible.',
            status: 'proposed',
            createdAt: '2026-03-20T11:30:00.000Z',
          },
        ],
        messages: [
          {
            id: 'b2bm-1',
            rfqId: 'rfq-seed-001',
            senderRole: 'seller',
            senderName: 'TechNova Informatique',
            storeId: 'store-technova',
            body: 'Bonjour, nos 12 postes sont disponibles en stock Ankorondrano. Nous offrons la livraison et le pré-paramétrage.',
            createdAt: '2026-03-20T09:05:00.000Z',
          },
          {
            id: 'b2bm-2',
            rfqId: 'rfq-seed-001',
            senderRole: 'buyer',
            senderName: 'Cabinet Horizon Conseil SARL',
            body: 'Parfait, pouvez-vous confirmer que la facture mentionnera bien le NIF/STAT de notre société ?',
            createdAt: '2026-03-20T10:12:00.000Z',
          },
        ],
        createdAt: '2026-03-19T14:00:00.000Z',
      },
      {
        id: 'rfq-seed-002',
        rfqNumber: 'RFQ-2026-002',
        clientId: 'cli-001',
        customerId: 'cust-001',
        companyOrName: 'Université Tech Campus Fianarantsoa',
        contact: 'infra@campus-fianar.mg · +261 32 88 210 15',
        productId: router.id,
        productName: router.name,
        categoryName: 'Réseau & Sécurité',
        quantity: 20,
        specifications: 'Déploiement Wi-Fi 6E campus avec gestion centralisée et PoE+.',
        targetBudget: 9500000,
        desiredLeadTimeDays: 7,
        deliveryLocation: 'Fianarantsoa — Centre',
        frequency: 'mensuelle',
        status: 'open',
        offers: [
          {
            id: 'off-b2b-3',
            rfqId: 'rfq-seed-002',
            storeId: 'store-infoconnect',
            storeName: 'InfoConnect Tana',
            unitPrice: Math.round(router.price * 0.84),
            moq: 15,
            leadTimeDays: 4,
            shippingFee: 45000,
            warranty: 'Garantie remplacement standard 24 mois',
            paymentTerms: 'Acompte 40% + solde 15 jours fin de mois',
            validUntil: '2026-12-30',
            note: 'Tarif éducation / volume >= 15 bornes avec assistance configuration VLAN.',
            status: 'proposed',
            createdAt: '2026-03-21T08:15:00.000Z',
          },
        ],
        messages: [],
        createdAt: '2026-03-20T16:40:00.000Z',
      },
    ];

    this.afterSalesCases = [
      {
        id: 'sav-case-001',
        clientId: 'cli-001',
        orderId: 'ord-seed-1000',
        orderNumber: 'CMD-1000',
        storeId: 'store-technova',
        storeName: 'TechNova Informatique',
        type: 'repair',
        itemSummary: laptop.name,
        reason: 'Demande de vérification chargeur USB-C sous garantie 24 mois',
        status: 'in_review',
        messages: [
          {
            id: 'asm-1',
            senderRole: 'client',
            senderName: 'Andry Rakotomalala',
            body: 'Bonjour, je souhaite vérifier le câble d’alimentation reçu avec le portable lors de mon passage à Ankorondrano.',
            createdAt: '2026-03-21T09:00:00.000Z',
          },
          {
            id: 'asm-2',
            senderRole: 'store',
            senderName: 'TechNova Informatique',
            body: 'Bonjour Andry, vous pouvez passer à notre comptoir atelier avec la facture CMD-1000 pour un test immédiat et échange standard si besoin.',
            createdAt: '2026-03-21T09:35:00.000Z',
          },
        ],
        createdAt: '2026-03-21T09:00:00.000Z',
      },
    ];

    this.searchEvents = [
      { query: 'ordinateur portable', resultsCount: 9, createdAt: '2026-03-21T08:00:00.000Z' },
      { query: 'routeur wifi 6e', resultsCount: 5, createdAt: '2026-03-21T08:10:00.000Z' },
      { query: 'baskets cuir 42', resultsCount: 6, createdAt: '2026-03-21T08:15:00.000Z' },
    ];
  }

  releaseExpiredReservations(): void {
    const now = Date.now();
    this.stockReservations = this.stockReservations.filter((r) => new Date(r.expiresAt).getTime() > now);
  }

  reserveCartStock(
    cartSessionKey: string,
    items: { variantId: string; quantity: number }[],
  ): { ok: true; reservations: StockReservation[]; expiresAt: string } | { ok: false; error: string } {
    this.releaseExpiredReservations();
    const key = cartSessionKey.trim() || `cart-${crypto.randomUUID().slice(0, 8)}`;
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();

    for (const item of items) {
      const qty = Math.max(1, Math.trunc(Number(item.quantity)));
      const variant = this.variants.find((v) => v.id === item.variantId && v.status === 'active');
      if (!variant) continue;
      const product = this.products.find((p) => p.id === variant.productId);
      if (!product || product.type !== 'physical') continue;
      const stk = this.stock.find((s) => s.variantId === variant.id);
      const heldByOthers = this.stockReservations
        .filter((r) => r.variantId === variant.id && r.cartSessionKey !== key)
        .reduce((sum, r) => sum + r.quantity, 0);
      const free = Math.max(0, (stk?.available ?? 0) - heldByOthers);
      if (free < qty) {
        return {
          ok: false,
          error: `Stock insuffisant pour réserver ${product.name} (${variant.name}) : ${free} disponible(s).`,
        };
      }
    }

    // Replace existing reservations for this cart session
    this.stockReservations = this.stockReservations.filter((r) => r.cartSessionKey !== key);
    const created: StockReservation[] = [];
    for (const item of items) {
      const qty = Math.max(1, Math.trunc(Number(item.quantity)));
      const variant = this.variants.find((v) => v.id === item.variantId);
      const product = variant ? this.products.find((p) => p.id === variant.productId) : undefined;
      if (!variant || !product || product.type !== 'physical') continue;
      const rec: StockReservation = {
        id: `res-${crypto.randomUUID().slice(0, 8)}`,
        cartSessionKey: key,
        variantId: variant.id,
        quantity: qty,
        expiresAt,
      };
      this.stockReservations.push(rec);
      created.push(rec);
    }

    this.save();
    return { ok: true, reservations: clone(created), expiresAt };
  }

  submitB2BRfq(input: {
    clientId?: string;
    customerId?: string;
    companyOrName: string;
    contact: string;
    productId?: string;
    categoryName: string;
    quantity: number;
    specifications: string;
    targetBudget?: number;
    desiredLeadTimeDays: number;
    deliveryLocation: string;
    frequency: OrderFrequency;
    nif?: string;
    stat?: string;
    billingAddress?: string;
    paymentTermsPreference?: string;
    attachmentName?: string;
  }): { ok: true; rfq: B2BRfqRequest } | { ok: false; error: string } {
    if (!input.companyOrName.trim() || !input.contact.trim() || !input.specifications.trim()) {
      return { ok: false, error: 'Entreprise/Nom, contact et spécifications techniques obligatoires.' };
    }
    const qty = Math.max(1, Math.trunc(Number(input.quantity || 1)));
    const prod = input.productId ? this.products.find((p) => p.id === input.productId) : undefined;
    const matchingStores = prod
      ? this.stores.filter((s) => s.id === prod.storeId || (prod.storeId === 'store-technova' && s.id === 'store-infoconnect'))
      : this.stores.slice(0, 2);

    const rfqId = `rfq-${crypto.randomUUID().slice(0, 8)}`;
    const maxSeq = this.b2bRfqs.reduce((max, r) => {
      const m = r.rfqNumber.match(/(\d+)$/);
      const n = m ? Number(m[1]) : 0;
      return Math.max(max, Number.isFinite(n) ? n : 0);
    }, 0);
    const rfqNumber = `RFQ-${new Date().getFullYear()}-${String(maxSeq + 1).padStart(3, '0')}`;
    const baseRefPrice = prod ? prod.price : 250000;
    const volumePricing = prod?.volumeTiers?.length
      ? calculateVolumeUnitPrice(prod.price, qty, prod.volumeTiers)
      : null;

    const autoOffers: B2BQuoteOffer[] = matchingStores.map((st, idx) => {
      const discountFactor = qty >= 20 ? 0.82 : qty >= 10 ? 0.88 : 0.94;
      const computedBase = volumePricing ? volumePricing.unitPrice : Math.round(baseRefPrice * discountFactor);
      const unitPrice = idx === 0 ? computedBase : Math.round(computedBase * (1 + idx * 0.03));
      return {
        id: `off-${crypto.randomUUID().slice(0, 8)}`,
        rfqId,
        storeId: st.id,
        storeName: st.name,
        unitPrice,
        moq: Math.min(qty, idx === 0 ? 5 : 3),
        leadTimeDays: Math.max(1, Math.min(input.desiredLeadTimeDays || 5, 2 + idx * 2)),
        shippingFee: input.deliveryLocation.toLowerCase().includes('antananarivo') && idx === 0 ? 0 : 25000,
        warranty: 'Garantie professionnelle 24 mois + facture TVA 20%',
        paymentTerms:
          input.paymentTermsPreference?.trim() ||
          (idx === 0 ? '30% acompte + 70% à la réception' : '50% commande + 50% livraison'),
        validUntil: new Date(Date.now() + 21 * 86400 * 1000).toISOString().slice(0, 10),
        note: `Proposition B2B pré-chiffrée pour ${qty} unité(s) livrées à ${input.deliveryLocation}.`,
        status: 'proposed',
        createdAt: new Date().toISOString(),
      };
    });

    const rfq: B2BRfqRequest = {
      id: rfqId,
      rfqNumber,
      clientId: input.clientId,
      customerId: input.customerId,
      companyOrName: input.companyOrName.trim(),
      contact: input.contact.trim(),
      ...(prod ? { productId: prod.id, productName: prod.name } : {}),
      categoryName: input.categoryName.trim() || 'Équipement Multi-Boutiques',
      quantity: qty,
      specifications: input.specifications.trim(),
      ...(input.targetBudget && input.targetBudget > 0 ? { targetBudget: Number(input.targetBudget) } : {}),
      desiredLeadTimeDays: Math.max(1, Number(input.desiredLeadTimeDays || 5)),
      deliveryLocation: input.deliveryLocation.trim() || 'Antananarivo',
      frequency: input.frequency || 'ponctuelle',
      ...(input.nif?.trim() ? { nif: input.nif.trim() } : {}),
      ...(input.stat?.trim() ? { stat: input.stat.trim() } : {}),
      ...(input.billingAddress?.trim() ? { billingAddress: input.billingAddress.trim() } : {}),
      ...(input.paymentTermsPreference?.trim() ? { paymentTermsPreference: input.paymentTermsPreference.trim() } : {}),
      ...(input.attachmentName?.trim() ? { attachmentName: input.attachmentName.trim() } : {}),
      status: autoOffers.length > 0 ? 'quoted' : 'open',
      offers: autoOffers,
      messages: [
        {
          id: `b2bm-${crypto.randomUUID().slice(0, 8)}`,
          rfqId,
          senderRole: 'seller',
          senderName: matchingStores[0]?.name || 'TechNova Informatique',
          storeId: matchingStores[0]?.id,
          body: `Demande ${rfqNumber} enregistrée. ${autoOffers.length} proposition(s) chiffrée(s) disponible(s) pour ${qty} unité(s).`,
          createdAt: new Date().toISOString(),
        },
      ],
      createdAt: new Date().toISOString(),
    };

    this.b2bRfqs.unshift(rfq);
    this.save();
    return { ok: true, rfq: clone(rfq) };
  }

  addB2BMessage(
    rfqId: string,
    input: { senderRole: 'buyer' | 'seller'; senderName: string; storeId?: string; body: string },
  ): { ok: true; rfq: B2BRfqRequest } | { ok: false; error: string } {
    const rfq = this.b2bRfqs.find((r) => r.id === rfqId);
    if (!rfq) return { ok: false, error: 'Demande de devis B2B introuvable.' };
    if (rfq.status === 'cancelled') return { ok: false, error: 'Cette demande de devis a été annulée.' };
    if (!input.body.trim()) return { ok: false, error: 'Le message ne peut pas être vide.' };

    const msg: B2BMessage = {
      id: `b2bm-${crypto.randomUUID().slice(0, 8)}`,
      rfqId: rfq.id,
      senderRole: input.senderRole,
      senderName: input.senderName.trim() || 'Acheteur Pro',
      ...(input.storeId ? { storeId: input.storeId } : {}),
      body: input.body.trim(),
      createdAt: new Date().toISOString(),
    };
    rfq.messages.push(msg);
    if (rfq.status !== 'converted') rfq.status = 'negotiating';
    this.save();
    return { ok: true, rfq: clone(rfq) };
  }

  cancelB2BRfq(
    rfqId: string,
    clientId: string,
    customerId?: string,
  ): { ok: true; rfq: B2BRfqRequest } | { ok: false; status: number; error: string } {
    const rfq = this.b2bRfqs.find((r) => r.id === rfqId);
    if (!rfq) return { ok: false, status: 404, error: 'Demande de devis B2B introuvable.' };
    const isOwner = rfq.clientId === clientId || (customerId && rfq.customerId === customerId);
    if (!isOwner) return { ok: false, status: 403, error: 'Accès refusé à cette demande de devis.' };
    if (rfq.status === 'converted') {
      return { ok: false, status: 400, error: 'Un devis déjà converti en commande ne peut pas être annulé.' };
    }
    if (rfq.status === 'cancelled') {
      return { ok: true, rfq: clone(rfq) };
    }
    rfq.status = 'cancelled';
    rfq.offers.forEach((o) => {
      if (o.status === 'proposed') o.status = 'declined';
    });
    this.save();
    return { ok: true, rfq: clone(rfq) };
  }

  convertB2BQuoteToOrder(input: {
    rfqId: string;
    offerId: string;
    idempotencyKey: string;
    customerId?: string;
    customerName?: string;
    customerPhone?: string;
    customerEmail?: string;
  }): { ok: true; order: Order; rfq: B2BRfqRequest } | { ok: false; error: string } {
    const rfq = this.b2bRfqs.find((r) => r.id === input.rfqId);
    if (!rfq) return { ok: false, error: 'Demande de devis introuvable.' };
    if (rfq.status === 'cancelled') {
      return { ok: false, error: 'Impossible de convertir un devis annulé.' };
    }
    const offer = rfq.offers.find((o) => o.id === input.offerId);
    if (!offer) return { ok: false, error: 'Offre fournisseur introuvable.' };

    if (rfq.status === 'converted' && rfq.convertedOrderId) {
      const existingOrder = this.orders.find((o) => o.id === rfq.convertedOrderId);
      if (existingOrder) {
        return { ok: true, order: clone(existingOrder), rfq: clone(rfq) };
      }
    }

    const targetProduct =
      (rfq.productId ? this.products.find((p) => p.id === rfq.productId) : undefined) ??
      this.products.find((p) => p.storeId === offer.storeId) ??
      this.products[0];
    const targetVariant =
      this.variants.find((v) => v.productId === targetProduct.id && v.status === 'active') ?? this.variants[0];

    const stk = this.stock.find((s) => s.variantId === targetVariant.id);
    if (targetProduct.type === 'physical' && stk && stk.available < rfq.quantity) {
      // Top up B2B warehouse incoming allocation if supplier confirmed MOQ/leadTime
      stk.available += rfq.quantity;
    }

    const orderRes = this.createOrder({
      idempotencyKey: input.idempotencyKey,
      customerId: input.customerId || rfq.customerId,
      customerName: input.customerName || rfq.companyOrName,
      customerPhone: input.customerPhone || rfq.contact,
      customerEmail: input.customerEmail,
      deliveryMethod: 'delivery',
      deliveryAddress: rfq.deliveryLocation,
      b2bQuoteId: rfq.id,
      source: 'b2b',
      items: [{ variantId: targetVariant.id, quantity: rfq.quantity, overrideUnitPrice: offer.unitPrice }],
    });

    if (!orderRes.ok) {
      return { ok: false, error: orderRes.error };
    }

    rfq.offers.forEach((o) => {
      o.status = o.id === offer.id ? 'accepted' : 'declined';
    });
    rfq.status = 'converted';
    rfq.convertedOrderId = orderRes.order.id;
    rfq.convertedOrderNumber = orderRes.order.orderNumber;
    this.save();

    return { ok: true, order: orderRes.order, rfq: clone(rfq) };
  }

  createAfterSalesCase(input: {
    clientId: string;
    customerId: string;
    orderId: string;
    type: AfterSalesCase['type'];
    itemSummary?: string;
    reason: string;
  }): { ok: true; afterSalesCase: AfterSalesCase } | { ok: false; error: string } {
    const order = this.orders.find((o) => o.id === input.orderId && o.customerId === input.customerId);
    if (!order) return { ok: false, error: 'Commande introuvable pour ce compte.' };
    if (input.reason.trim().length < 5) {
      return { ok: false, error: 'Veuillez préciser le motif (5 caractères minimum).' };
    }
    const primaryAlloc = order.storeAllocations[0];
    const newCase: AfterSalesCase = {
      id: `sav-case-${crypto.randomUUID().slice(0, 8)}`,
      clientId: input.clientId,
      orderId: order.id,
      orderNumber: order.orderNumber,
      storeId: primaryAlloc?.storeId,
      storeName: primaryAlloc?.storeName,
      type: input.type,
      itemSummary: input.itemSummary?.trim() || order.items.map((i) => i.productName).join(', '),
      reason: input.reason.trim(),
      status: 'open',
      messages: [
        {
          id: `asm-${crypto.randomUUID().slice(0, 8)}`,
          senderRole: 'client',
          senderName: order.customerName,
          body: input.reason.trim(),
          createdAt: new Date().toISOString(),
        },
      ],
      createdAt: new Date().toISOString(),
    };
    this.afterSalesCases.unshift(newCase);
    this.save();
    return { ok: true, afterSalesCase: clone(newCase) };
  }

  replyAfterSalesCase(
    caseId: string,
    clientId: string,
    senderName: string,
    body: string,
  ): { ok: true; afterSalesCase: AfterSalesCase } | { ok: false; error: string } {
    const found = this.afterSalesCases.find((c) => c.id === caseId && c.clientId === clientId);
    if (!found) return { ok: false, error: 'Dossier après-vente introuvable.' };
    if (!body.trim()) return { ok: false, error: 'Le message est vide.' };

    found.messages.push({
      id: `asm-${crypto.randomUUID().slice(0, 8)}`,
      senderRole: 'client',
      senderName,
      body: body.trim(),
      createdAt: new Date().toISOString(),
    });
    if (found.status === 'open') found.status = 'in_review';
    this.save();
    return { ok: true, afterSalesCase: clone(found) };
  }

  rateOrderDelivery(
    orderId: string,
    customerId: string,
    rating: number,
    comment: string,
  ): { ok: true; order: Order } | { ok: false; error: string } {
    const order = this.orders.find((o) => o.id === orderId && o.customerId === customerId);
    if (!order) return { ok: false, error: 'Commande introuvable.' };
    order.deliveryRating = {
      rating: Math.min(5, Math.max(1, Math.round(rating))),
      comment: comment.trim(),
      createdAt: new Date().toISOString(),
    };
    this.save();
    return { ok: true, order: clone(order) };
  }

  submitContentReport(input: {
    targetType: ContentReport['targetType'];
    targetId: string;
    reason: string;
    details: string;
    reporterContact?: string;
  }): ContentReport {
    const report: ContentReport = {
      id: `rep-${crypto.randomUUID().slice(0, 8)}`,
      targetType: input.targetType,
      targetId: input.targetId,
      reason: input.reason.trim(),
      details: input.details.trim(),
      reporterContact: input.reporterContact?.trim(),
      status: 'open',
      createdAt: new Date().toISOString(),
    };
    this.contentReports.unshift(report);
    this.save();
    return clone(report);
  }

  trackSearchEvent(query: string, resultsCount: number): void {
    const clean = query.trim();
    if (!clean) return;
    this.searchEvents.unshift({
      query: clean,
      resultsCount: Math.max(0, Math.trunc(resultsCount)),
      createdAt: new Date().toISOString(),
    });
    if (this.searchEvents.length > 500) {
      this.searchEvents.length = 500;
    }
    this.save();
  }

  getSearchAnalyticsSummary(): SearchAnalyticsSummary {
    const totalSearches = this.searchEvents.length;
    const zeroEvents = this.searchEvents.filter((e) => e.resultsCount === 0);
    const counts = new Map<string, number>();
    for (const ev of zeroEvents) {
      const q = ev.query.toLowerCase();
      counts.set(q, (counts.get(q) ?? 0) + 1);
    }
    const topZeroQueries = Array.from(counts.entries())
      .map(([query, count]) => ({ query, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);
    return {
      totalSearches,
      zeroResultCount: zeroEvents.length,
      zeroResultRate: totalSearches > 0 ? Number(((zeroEvents.length / totalSearches) * 100).toFixed(1)) : 0,
      topZeroQueries,
    };
  }

  isOrderShipped(order: Order): boolean {
    return order.status === 'ready' || (order.status as string) === 'expédiée';
  }

  getOrderTrackingLocation(
    orderIdOrNumber: string,
    restrictCustomer?: { customerId: string; email?: string },
  ):
    | {
        ok: true;
        orderId: string;
        orderNumber: string;
        status: Order['status'];
        shipped: boolean;
        tracking: DeliveryTrackingLocation | null;
      }
    | { ok: false; error: string } {
    const clean = orderIdOrNumber.trim();
    const order = this.orders.find(
      (o) => o.id === clean || o.orderNumber.toUpperCase() === clean.toUpperCase(),
    );
    if (!order) {
      return { ok: false, error: 'Commande introuvable.' };
    }
    if (restrictCustomer) {
      const owns =
        order.customerId === restrictCustomer.customerId ||
        (restrictCustomer.email &&
          order.customerEmail?.toLowerCase() === restrictCustomer.email.toLowerCase());
      if (!owns) {
        return { ok: false, error: 'Commande introuvable pour ce compte.' };
      }
    }

    const shipped = this.isOrderShipped(order);
    if (!shipped) {
      return {
        ok: true,
        orderId: order.id,
        orderNumber: order.orderNumber,
        status: order.status,
        shipped: false,
        tracking: null,
      };
    }

    const primaryStoreId = order.storeAllocations[0]?.storeId;
    const primaryStore = this.stores.find((s) => s.id === primaryStoreId) ?? this.stores[0];
    const isFianar =
      order.deliveryAddress.toLowerCase().includes('fianarantsoa') ||
      primaryStore?.city.toLowerCase().includes('fianarantsoa');

    const storeCoordMap: Record<string, { lat: number; lng: number; label: string }> = {
      'store-technova': { lat: -18.8865, lng: 47.5255, label: 'TechNova · Ankorondrano, Antananarivo' },
      'store-urbanshoes': { lat: -18.9086, lng: 47.5218, label: 'Urban Shoes · Analakely, Antananarivo' },
      'store-infoconnect': { lat: -18.9032, lng: 47.5236, label: 'InfoConnect · Behoririka, Antananarivo' },
      'store-modastyle': { lat: -21.4527, lng: 47.0857, label: 'ModaStyle · Tsianolondroa, Fianarantsoa' },
    };

    const origin =
      (primaryStore && storeCoordMap[primaryStore.id]) ||
      (isFianar
        ? { lat: -21.4527, lng: 47.0857, label: `${primaryStore?.name ?? 'Entrepôt'} · Fianarantsoa` }
        : { lat: -18.8865, lng: 47.5255, label: `${primaryStore?.name ?? 'Entrepôt'} · Ankorondrano` });

    const destination = isFianar
      ? { lat: -21.4586, lng: 47.0921, label: order.deliveryAddress || 'Fianarantsoa Centre' }
      : { lat: -18.9114, lng: 47.5252, label: order.deliveryAddress || 'Analakely, Antananarivo 101' };

    const waypoints = isFianar
      ? [
          { lat: -21.4534, lng: 47.0869, zone: 'Avenue Printemps · Tsianolondroa' },
          { lat: -21.4549, lng: 47.0884, zone: 'Carrefour Ankofafa · Fianarantsoa' },
          { lat: -21.4562, lng: 47.0897, zone: 'Boulevard Philibert Tsiranana' },
          { lat: -21.4573, lng: 47.0908, zone: 'Rond-point Ambalapaiso' },
          { lat: -21.4581, lng: 47.0916, zone: 'Approche adresse destinataire' },
        ]
      : [
          { lat: -18.8912, lng: 47.5248, zone: 'Route des Hydrocarbures · Ankorondrano' },
          { lat: -18.8964, lng: 47.5239, zone: 'Carrefour Antanimena · Antananarivo' },
          { lat: -18.9018, lng: 47.5231, zone: 'Avenue Behoririka · Antananarivo' },
          { lat: -18.9061, lng: 47.5242, zone: 'Rond-point Soarano · Analakely' },
          { lat: -18.9092, lng: 47.5249, zone: 'Avenue de l’Indépendance · Analakely' },
        ];

    const prevCount = this.trackingPollCounts.get(order.id) ?? 0;
    this.trackingPollCounts.set(order.id, prevCount + 1);
    this.save();

    const wpIndex = prevCount % waypoints.length;
    const currentWp = waypoints[wpIndex];
    const progressSteps = [32, 48, 64, 78, 91];
    const deliveryVehicle: DeliveryVehicle = order.deliveryVehicle === 'voiture' ? 'voiture' : 'moto';
    const etaSteps = deliveryVehicle === 'moto' ? [14, 10, 7, 4, 2] : [22, 16, 11, 6, 3];

    const tracking: DeliveryTrackingLocation = {
      orderId: order.id,
      orderNumber: order.orderNumber,
      status: order.status,
      shipped: true,
      lat: currentWp.lat,
      lng: currentWp.lng,
      origin,
      destination,
      courierName: isFianar ? 'Toky Raveloson' : 'Mamy Rakotonirina',
      courierPhone: isFianar ? '+261 34 78 214 09' : '+261 34 55 901 42',
      deliveryVehicle,
      vehicleLabel:
        deliveryVehicle === 'moto'
          ? 'Moto Express TechBoutique · 1184 TAN'
          : 'Voiture Climatisée TechBoutique · 4812 TAD',
      etaMinutes: etaSteps[wpIndex],
      progressPercent: progressSteps[wpIndex],
      currentAddressLabel: currentWp.zone,
      lastUpdatedAt: new Date().toISOString(),
    };

    return {
      ok: true,
      orderId: order.id,
      orderNumber: order.orderNumber,
      status: order.status,
      shipped: true,
      tracking,
    };
  }

  private seedPromoCampaigns(): void {
    const shiftIsoDate = (offsetDays: number): string => {
      const d = new Date();
      d.setUTCHours(12, 0, 0, 0);
      d.setUTCDate(d.getUTCDate() + offsetDays);
      return d.toISOString().slice(0, 10);
    };
    const now = new Date().toISOString();
    this.promoCampaigns = [
      {
        id: 'promo-camp-01',
        title: 'Campagne Tech Rentrée Pro',
        kind: 'campaign',
        promoCode: 'TECH20',
        discountLabel: '-20 000 Ar dès 150 000 Ar',
        discountPercent: 15,
        storeIds: ['store-technova', 'store-infoconnect'],
        channel: 'marketplace',
        startDate: shiftIsoDate(-12),
        endDate: shiftIsoDate(5),
        active: true,
        description: 'Mise en avant ordinateurs portables, réseaux et accessoires pro.',
        createdBy: 'usr-superadmin',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'promo-flash-02',
        title: 'Vente Flash 48h — Sneakers & Streetwear',
        kind: 'flash_sale',
        discountLabel: '-25% sélection mode & baskets',
        discountPercent: 25,
        storeIds: ['store-urbanshoes', 'store-modastyle'],
        channel: 'all',
        startDate: shiftIsoDate(0),
        endDate: shiftIsoDate(2),
        active: true,
        description: 'Offre éclair sur les collections urbaines et pointures en stock.',
        createdBy: 'usr-admin-modastyle',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'promo-camp-03',
        title: 'Semaine Privilège Multi-Boutiques',
        kind: 'campaign',
        promoCode: 'BIENVENUE10',
        discountLabel: '-10% tout le catalogue',
        discountPercent: 10,
        storeIds: [],
        channel: 'all',
        startDate: shiftIsoDate(4),
        endDate: shiftIsoDate(10),
        active: true,
        description: 'Campagne nationale sur l’ensemble des 6 enseignes TechBoutique.',
        createdBy: 'usr-superadmin',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'promo-flash-04',
        title: 'Flash Livraison Moto Offerte',
        kind: 'flash_sale',
        promoCode: 'LIVRAISON0',
        discountLabel: 'Livraison 0 Ar dès 40 000 Ar',
        storeIds: [],
        channel: 'marketplace',
        startDate: shiftIsoDate(-8),
        endDate: shiftIsoDate(-5),
        active: true,
        description: 'Opération terminée sur les livraisons express Antananarivo.',
        createdBy: 'usr-superadmin',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'promo-flash-05',
        title: 'Vente Flash Digital & Formations',
        kind: 'flash_sale',
        discountLabel: '-30% Ebooks & Vidéos',
        discountPercent: 30,
        storeIds: ['store-digimedia', 'store-medialearn'],
        channel: 'web',
        startDate: shiftIsoDate(11),
        endDate: shiftIsoDate(13),
        active: true,
        description: 'Accès immédiat aux packs e-learning et licences numériques.',
        createdBy: 'usr-superadmin',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'promo-camp-06',
        title: 'Opération Cadeaux Fin d’Année',
        kind: 'campaign',
        discountLabel: '-12% coffrets & audio',
        discountPercent: 12,
        storeIds: ['store-technova', 'store-modastyle'],
        channel: 'all',
        startDate: shiftIsoDate(7),
        endDate: shiftIsoDate(19),
        active: false,
        description: 'Campagne en pause en attente de validation définitive des visuels.',
        createdBy: 'usr-superadmin',
        createdAt: now,
        updatedAt: now,
      },
    ];
  }

  listPromoCampaigns(actor: PublicStaffUser): PromoCampaign[] {
    return this.promoCampaigns
      .filter((promo) => {
        if (actor.role === 'SUPERADMIN') return true;
        if (promo.storeIds.length === 0) return true;
        return promo.storeIds.some((sid) => canAccessStore(actor, sid));
      })
      .sort((a, b) => a.startDate.localeCompare(b.startDate) || a.title.localeCompare(b.title))
      .map((p) => clone(p));
  }

  createPromoCampaign(
    actor: PublicStaffUser,
    raw: Record<string, unknown>,
  ): { ok: true; promotion: PromoCampaign } | { ok: false; error: string } {
    if (actor.role === 'SUPERADMIN') {
      return { ok: false, error: 'Le superadmin ne modifie pas le calendrier promotionnel des boutiques (lecture seule).' };
    }
    const title = String(raw.title ?? '').trim().slice(0, 140);
    if (title.length < 3) {
      return { ok: false, error: 'Le titre de la campagne doit contenir au moins 3 caractères.' };
    }
    const kind: PromoCampaignKind = raw.kind === 'flash_sale' ? 'flash_sale' : 'campaign';
    const startDate = String(raw.startDate ?? '').trim();
    const endDate = String(raw.endDate ?? '').trim();
    const dateCheck = validatePromoCampaignDates(startDate, endDate);
    if (!dateCheck.valid) {
      return { ok: false, error: dateCheck.reason || 'Dates invalides.' };
    }

    const requestedStores = Array.isArray(raw.storeIds)
      ? Array.from(new Set(raw.storeIds.map(String).filter(Boolean)))
      : [];

    let storeIds = requestedStores;
    if (storeIds.length === 0) {
      storeIds = [...actor.storeIds];
    }
    if (storeIds.length === 0 || !storeIds.every((sid) => canAccessStore(actor, sid))) {
      return { ok: false, error: 'Périmètre boutique non autorisé pour cette campagne.' };
    }

    const validChannels: ('all' | ChannelType)[] = ['all', 'marketplace', 'pos', 'web', 'mobile'];
    const channel = validChannels.includes(raw.channel as 'all' | ChannelType)
      ? (raw.channel as 'all' | ChannelType)
      : 'all';

    const rawPercent = raw.discountPercent !== undefined && raw.discountPercent !== '' ? Number(raw.discountPercent) : undefined;
    if (rawPercent !== undefined && (!Number.isFinite(rawPercent) || rawPercent < 1 || rawPercent > 95)) {
      return { ok: false, error: 'Le pourcentage de remise doit être compris entre 1% et 95%.' };
    }

    const discountLabel =
      String(raw.discountLabel ?? '').trim().slice(0, 80) ||
      (rawPercent ? `-${Math.round(rawPercent)}%` : 'Offre promotionnelle');
    const promoCode = raw.promoCode ? String(raw.promoCode).trim().toUpperCase().slice(0, 24) : undefined;
    const now = new Date().toISOString();

    const promo: PromoCampaign = {
      id: `promo-${crypto.randomUUID().slice(0, 8)}`,
      title,
      kind,
      ...(promoCode ? { promoCode } : {}),
      discountLabel,
      ...(rawPercent !== undefined ? { discountPercent: Math.round(rawPercent) } : {}),
      storeIds,
      channel,
      startDate,
      endDate,
      active: raw.active !== false,
      description: raw.description ? String(raw.description).trim().slice(0, 400) : undefined,
      createdBy: actor.id,
      createdAt: now,
      updatedAt: now,
    };

    this.promoCampaigns.unshift(promo);
    this.addAudit({
      entityType: 'promotion',
      entityId: promo.id,
      action: 'create',
      actorId: actor.id,
      actorName: actor.name,
      storeId: storeIds[0] ?? null,
      summary: `Création ${kind === 'flash_sale' ? 'vente flash' : 'campagne'} "${promo.title}" (${promo.startDate} → ${promo.endDate})`,
    });
    this.save();
    return { ok: true, promotion: clone(promo) };
  }

  updatePromoCampaign(
    actor: PublicStaffUser,
    id: string,
    raw: Record<string, unknown>,
  ): { ok: true; promotion: PromoCampaign } | { ok: false; status: number; error: string } {
    if (actor.role === 'SUPERADMIN') {
      return { ok: false, status: 403, error: 'Le superadmin ne modifie pas le calendrier promotionnel des boutiques (lecture seule).' };
    }
    const idx = this.promoCampaigns.findIndex((p) => p.id === id);
    if (idx === -1) {
      return { ok: false, status: 404, error: 'Campagne ou vente flash introuvable.' };
    }
    const curr = this.promoCampaigns[idx];

    if (curr.storeIds.length === 0 || !curr.storeIds.every((sid) => canAccessStore(actor, sid))) {
      return { ok: false, status: 403, error: 'Vous ne pouvez modifier que les promotions de vos boutiques.' };
    }

    const nextTitle = raw.title !== undefined ? String(raw.title).trim().slice(0, 140) : curr.title;
    if (nextTitle.length < 3) {
      return { ok: false, status: 400, error: 'Le titre de la campagne doit contenir au moins 3 caractères.' };
    }

    const nextStart = raw.startDate !== undefined ? String(raw.startDate).trim() : curr.startDate;
    const nextEnd = raw.endDate !== undefined ? String(raw.endDate).trim() : curr.endDate;
    const dateCheck = validatePromoCampaignDates(nextStart, nextEnd);
    if (!dateCheck.valid) {
      return { ok: false, status: 400, error: dateCheck.reason || 'Dates invalides.' };
    }

    let nextStoreIds = curr.storeIds;
    if (Array.isArray(raw.storeIds)) {
      const candidate = Array.from(new Set(raw.storeIds.map(String).filter(Boolean)));
      if (candidate.length === 0 || !candidate.every((sid) => canAccessStore(actor, sid))) {
        return { ok: false, status: 403, error: 'Périmètre boutique non autorisé.' };
      }
      nextStoreIds = candidate;
    }

    const validChannels: ('all' | ChannelType)[] = ['all', 'marketplace', 'pos', 'web', 'mobile'];
    const nextChannel =
      raw.channel !== undefined && validChannels.includes(raw.channel as 'all' | ChannelType)
        ? (raw.channel as 'all' | ChannelType)
        : curr.channel;

    let nextPercent = curr.discountPercent;
    if (raw.discountPercent !== undefined) {
      if (raw.discountPercent === '' || raw.discountPercent === null) {
        nextPercent = undefined;
      } else {
        const parsed = Number(raw.discountPercent);
        if (!Number.isFinite(parsed) || parsed < 1 || parsed > 95) {
          return { ok: false, status: 400, error: 'Le pourcentage de remise doit être compris entre 1% et 95%.' };
        }
        nextPercent = Math.round(parsed);
      }
    }

    const nextKind: PromoCampaignKind =
      raw.kind === 'flash_sale' || raw.kind === 'campaign' ? raw.kind : curr.kind;

    const nextPromoCode =
      raw.promoCode !== undefined
        ? String(raw.promoCode).trim().toUpperCase().slice(0, 24) || undefined
        : curr.promoCode;

    const updated: PromoCampaign = {
      ...curr,
      title: nextTitle,
      kind: nextKind,
      promoCode: nextPromoCode,
      discountLabel:
        raw.discountLabel !== undefined
          ? String(raw.discountLabel).trim().slice(0, 80) || curr.discountLabel
          : curr.discountLabel,
      discountPercent: nextPercent,
      storeIds: nextStoreIds,
      channel: nextChannel,
      startDate: nextStart,
      endDate: nextEnd,
      active: raw.active !== undefined ? Boolean(raw.active) : curr.active,
      description:
        raw.description !== undefined ? String(raw.description).trim().slice(0, 400) || undefined : curr.description,
      updatedAt: new Date().toISOString(),
    };

    this.promoCampaigns[idx] = updated;
    this.addAudit({
      entityType: 'promotion',
      entityId: updated.id,
      action: 'update',
      actorId: actor.id,
      actorName: actor.name,
      storeId: updated.storeIds[0] ?? null,
      summary: `Mise à jour promotion "${updated.title}" (${updated.startDate} → ${updated.endDate}, ${updated.active ? 'active' : 'pause'})`,
    });
    this.save();
    return { ok: true, promotion: clone(updated) };
  }

  deletePromoCampaign(
    actor: PublicStaffUser,
    id: string,
  ): { ok: true } | { ok: false; status: number; error: string } {
    if (actor.role === 'SUPERADMIN') {
      return { ok: false, status: 403, error: 'Le superadmin ne modifie pas le calendrier promotionnel des boutiques (lecture seule).' };
    }
    const idx = this.promoCampaigns.findIndex((p) => p.id === id);
    if (idx === -1) {
      return { ok: false, status: 404, error: 'Campagne ou vente flash introuvable.' };
    }
    const curr = this.promoCampaigns[idx];
    if (curr.storeIds.length === 0 || !curr.storeIds.every((sid) => canAccessStore(actor, sid))) {
      return { ok: false, status: 403, error: 'Vous ne pouvez supprimer que les promotions de vos boutiques.' };
    }
    this.promoCampaigns.splice(idx, 1);
    this.addAudit({
      entityType: 'promotion',
      entityId: curr.id,
      action: 'delete',
      actorId: actor.id,
      actorName: actor.name,
      storeId: curr.storeIds[0] ?? null,
      summary: `Suppression promotion "${curr.title}"`,
    });
    this.save();
    return { ok: true };
  }
}

export const dbStore = new TechBoutiqueStore(process.env.DB_PATH === ':memory:' ? ':memory:' : undefined);
