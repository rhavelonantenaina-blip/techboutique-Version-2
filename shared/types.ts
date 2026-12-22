export type StaffRole =
  | 'SUPERADMIN'
  | 'ADMIN'
  | 'MANAGER'
  | 'STOCK_KEEPER'
  | 'ACCOUNTANT'
  | 'SUPPORT'
  | 'SELLER'
  | 'CASHIER'
  | 'LIVREUR';

/**
 * A file/photo/video attached to a private staff message. The binary is stored
 * on disk and served through an authenticated endpoint; `url` is the API path
 * (relative to /api/v1) the client prefixes with the configured base URL.
 */
export interface StaffAttachment {
  id: string;
  name: string;
  type: string;
  size: number;
  url: string;
}

/**
 * Private instant message exchanged between the superadmin and store staff.
 * Each message is strictly 1:1 (one sender, one recipient). Real-time delivery
 * is provided by polling the conversation endpoint or SSE; messages persist in
 * the store so history survives restarts.
 */
export interface StaffMessage {
  id: string;
  senderId: string;
  senderName: string;
  senderRole: StaffRole;
  recipientId: string;
  recipientName: string;
  recipientRole: StaffRole;
  body: string;
  createdAt: string;
  readAt: string | null;
  // Optional file/photo/video attachment (WhatsApp-style).
  attachment?: StaffAttachment;
  // Client-generated id for optimistic UI / idempotency on send.
  clientMessageId?: string;
}

/**
 * Browser push subscription for a staff user, used to deliver push notifications
 * (e.g. new unread private message) even when the tab is closed. One user may
 * hold several subscriptions (one per device/browser).
 */
export interface PushSubscription {
  id: string;
  staffUserId: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  createdAt: string;
}

// M00/Messenger — conversations structurées (ADMIN↔SUPERADMIN, ADMIN↔employés, ADMIN↔clients)
export type MessengerKind = 'ADMIN_SUPERADMIN' | 'ADMIN_STAFF' | 'ADMIN_CLIENT';
export type MessengerParticipantType = 'staff' | 'client';

export interface MessengerParticipant {
  type: MessengerParticipantType;
  id: string;
  name: string;
  role?: string;
}

export interface MessengerAttachment {
  id: string;
  name: string;
  type: string;
  size: number;
  url: string;
}

export interface MessengerMessage {
  id: string;
  conversationId: string;
  senderType: MessengerParticipantType;
  senderId: string;
  senderName: string;
  body: string;
  attachment?: MessengerAttachment;
  createdAt: string;
  readAt: string | null;
  clientMessageId?: string;
}

export interface MessengerConversation {
  id: string;
  kind: MessengerKind;
  subject: string;
  storeId?: string;
  participants: MessengerParticipant[];
  createdByType: MessengerParticipantType;
  createdById: string;
  createdAt: string;
  updatedAt: string;
  lastMessageAt: string;
  lastMessagePreview: string;
}

export interface MessengerNotification {
  id: string;
  userId: string;
  userType: MessengerParticipantType;
  conversationId: string;
  messageId: string;
  fromName: string;
  preview: string;
  createdAt: string;
  read: boolean;
}

export type Permission =
  | 'catalog.view'
  | 'catalog.edit'
  | 'categories.manage'
  | 'categories.read'
  | 'categories.create'
  | 'categories.update'
  | 'categories.reorder'
  | 'categories.move'
  | 'categories.manage_attributes'
  | 'categories.manage_filters'
  | 'categories.manage_channels'
  | 'categories.manage_seo'
  | 'categories.activate'
  | 'categories.deactivate'
  | 'categories.archive'
  | 'categories.restore'
  | 'categories.delete'
  | 'categories.audit.read'
  | 'categories.import'
  | 'categories.export'
  | 'attribute.read'
  | 'attribute.create'
  | 'attribute.update'
  | 'attribute.manage_values'
  | 'attribute.manage_groups'
  | 'attribute.manage_units'
  | 'attribute.manage_category_links'
  | 'attribute.activate'
  | 'attribute.deactivate'
  | 'attribute.archive'
  | 'attribute.restore'
  | 'attribute.delete'
  | 'attribute.import'
  | 'attribute.export'
  | 'attribute.audit.read'
  | 'catalog.brand.read'
  | 'catalog.brand.create'
  | 'catalog.brand.update'
  | 'catalog.brand.status'
  | 'catalog.brand.manage_media'
  | 'catalog.brand.manage_categories'
  | 'catalog.brand.manage_visibility'
  | 'catalog.brand.audit'
  | 'catalog.range.read'
  | 'catalog.range.create'
  | 'catalog.range.update'
  | 'catalog.range.status'
  | 'catalog.range.manage_media'
  | 'catalog.range.manage_categories'
  | 'catalog.range.manage_visibility'
  | 'catalog.range.audit'
  | 'catalog.settings.read'
  | 'catalog.settings.update'
  | 'catalog.settings.products'
  | 'catalog.settings.categories'
  | 'catalog.settings.pricing'
  | 'catalog.settings.stock'
  | 'catalog.settings.media'
  | 'catalog.settings.seo'
  | 'catalog.settings.channels'
  | 'catalog.settings.import'
  | 'catalog.settings.workflow'
  | 'catalog.settings.security'
  | 'catalog.settings.audit'
  | 'catalog.import.read'
  | 'catalog.import.create'
  | 'catalog.import.execute'
  | 'catalog.import.manage_templates'
  | 'catalog.import.view_history'
  | 'catalog.import.auto_create_reference'
  | 'catalog.import.update_existing'
  | 'catalog.export.read'
  | 'catalog.export.create'
  | 'catalog.export.manage_templates'
  | 'catalog.export.view_history'
  | 'sales_channel.read'
  | 'sales_channel.create'
  | 'sales_channel.update'
  | 'sales_channel.activate'
  | 'sales_channel.suspend'
  | 'sales_channel.archive'
  | 'sales_channel.boutique.read'
  | 'sales_channel.boutique.manage'
  | 'sales_channel.product.read'
  | 'sales_channel.product.manage'
  | 'sales_channel.settings.read'
  | 'sales_channel.settings.manage'
  | 'sales_channel.audit.read'
  | 'exploitant.read'
  | 'exploitant.create'
  | 'exploitant.update'
  | 'exploitant.verify'
  | 'exploitant.archive'
  | 'exploitant.document.read'
  | 'exploitant.document.write'
  | 'exploitant.audit.read'
  | 'membership.read'
  | 'membership.create'
  | 'membership.update'
  | 'membership.revoke'
  | 'media.manage'
  | 'payment.verify'
  | 'payment.approve'
  | 'payment.owner.approve'
  | 'delivery.view'
  | 'delivery.update'
  | 'stock.view'
  | 'stock.edit'
  | 'pos.sell'
  | 'orders.view'
  | 'orders.manage'
  | 'customers.view'
  | 'customers.edit'
  | 'reports.view'
  | 'settings.edit'
  | 'users.manage'
  | 'stores.manage'
  | 'subscriptions.manage'
  // --- Permissions Produit universel (SECURITY-WORKFLOW-PRODUCT §4) ---
  | 'product.read'
  | 'product.create'
  | 'product.update'
  | 'product.archive'
  | 'product.restore'
  | 'product.publish'
  | 'product.unpublish'
  | 'product.duplicate'
  | 'product.media.read'
  | 'product.media.create'
  | 'product.media.update'
  | 'product.media.delete'
  | 'product.attribute.read'
  | 'product.attribute.update'
  | 'product.price.read'
  | 'product.price.update'
  | 'product.price.override_minimum'
  | 'product.variant.read'
  | 'product.variant.create'
  | 'product.variant.update'
  | 'product.variant.disable'
  | 'product.variant.delete'
  | 'product.inventory.read'
  | 'product.inventory.adjust'
  | 'product.inventory.transfer'
  | 'product.identifier.read'
  | 'product.identifier.create'
  | 'product.identifier.update'
  | 'product.serial.read'
  | 'product.serial.create'
  | 'product.serial.update'
  | 'product.batch.read'
  | 'product.batch.create'
  | 'product.batch.update'
  | 'product.supplier.read'
  | 'product.supplier.manage'
  | 'product.warranty.read'
  | 'product.warranty.manage'
  | 'product.logistics.read'
  | 'product.logistics.manage'
  | 'product.channel.read'
  | 'product.channel.manage'
  | 'product.marketplace.read'
  | 'product.marketplace.submit'
  | 'product.marketplace.review'
  | 'product.marketplace.approve'
  | 'product.marketplace.reject'
  | 'product.marketplace.suspend'
  | 'product.audit.read';

export type ChannelType = 'pos' | 'web' | 'mobile' | 'marketplace' | 'b2b';

export type SalesChannelStatus = 'DRAFT' | 'ACTIVE' | 'SUSPENDED' | 'ARCHIVED';

export type SalesChannelType = 'POS' | 'WEB' | 'MOBILE' | 'ASSISTED' | 'MARKETPLACE' | 'MANUAL' | 'B2B';

export interface SalesChannel {
  id: string;
  tenantId: string;
  code: string;
  name: string;
  type: SalesChannelType;
  description?: string;
  status: SalesChannelStatus;
  createdAt: string;
  updatedAt: string;
  version?: number;
}

export interface BoutiqueSalesChannel {
  id: string;
  tenantId: string;
  boutiqueId: string;
  channelId: string;
  status: 'ACTIVE' | 'INACTIVE';
  activatedAt?: string;
  deactivatedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export type CategoryStatus = 'active' | 'inactive' | 'archived';
export type ProductStatus =
  | 'draft'
  | 'ready'
  | 'active'
  | 'inactive'
  | 'pending_approval'
  | 'published'
  | 'suspended'
  | 'archived';
export type VariantStatus = 'active' | 'inactive';
export type ProductType =
  | 'physical'
  | 'variant'
  | 'digital'
  | 'service'
  | 'bundle'
  | 'on_demand'
  | 'subscription'
  | 'rental';
export type StoreStatus = 'active' | 'inactive';
export type CustomerType = 'individual' | 'business';
export type CustomerStatus = 'active' | 'inactive' | 'blocked' | 'archived';

// M02 — Exploitants et conformité
export type ExploitantStatus = 'DRAFT' | 'PENDING' | 'VERIFIED' | 'REJECTED' | 'SUSPENDED' | 'ARCHIVED';
export type LegalForm = 'INDIVIDUAL' | 'SARL' | 'SA' | 'SAS' | 'ASSOCIATION' | 'OTHER';

export interface Exploitant {
  id: string;
  tenantId: string;
  name: string;
  code: string;
  legalForm: LegalForm;
  registrationNumber?: string;
  taxId?: string;
  rcsNumber?: string;
  status: ExploitantStatus;
  country: string;
  address?: string;
  phone?: string;
  email?: string;
  storeIds: string[];
  createdAt: string;
  updatedAt: string;
  version?: number;
}

export interface ExploitantDocument {
  id: string;
  exploitantId: string;
  type: 'NIF' | 'STAT' | 'RCS' | 'CIN' | 'JUSTIF' | 'OTHER';
  fileName: string;
  fileUrl?: string;
  status: 'PENDING' | 'VERIFIED' | 'REJECTED';
  expiresAt?: string;
  createdAt: string;
}

// M00 — Membership / Assignment (affectation contextualisée)
export type MembershipStatus = 'INVITED' | 'ACTIVE' | 'SUSPENDED' | 'REVOKED';

export interface Membership {
  id: string;
  userId: string;
  organizationId: string;
  boutiqueId?: string;
  serviceId?: string;
  role: string;
  status: MembershipStatus;
  validFrom?: string;
  validUntil?: string;
  createdAt: string;
  updatedAt: string;
}

// M00 — OneTimeToken (invitations / réinitialisation, usage unique)
export type OneTimeTokenPurpose = 'INVITATION' | 'PASSWORD_RESET' | 'MFA_RECOVERY';

export interface OneTimeToken {
  id: string;
  userId?: string;
  purpose: OneTimeTokenPurpose;
  tokenHash: string;
  expiresAt: string;
  consumedAt?: string;
  metadata?: Record<string, unknown>;
  createdAt: string;
}

// M00 — MFA
export type MfaFactorType = 'TOTP';
export type MfaFactorStatus = 'PENDING' | 'VERIFIED' | 'DISABLED';

export interface MfaFactor {
  id: string;
  userId: string;
  type: MfaFactorType;
  secretCiphertext: string;
  status: MfaFactorStatus;
  verifiedAt?: string;
  disabledAt?: string;
  createdAt: string;
}

// M04 — Cycle de vie opérationnel des boutiques
export type LifecycleBlockType = 'FINANCIAL' | 'COMPLIANCE' | 'SECURITY' | 'ADMINISTRATIVE' | 'VOLUNTARY' | 'CONFIGURATION';
export interface LifecycleBlock {
  id: string;
  boutiqueId: string;
  type: LifecycleBlockType;
  status: 'ACTIVE' | 'CLEARED';
  reasonCode: string;
  reasonSummary: string;
  createdAt: string;
  clearedAt?: string;
}
export type LifecycleRequestType = 'ACTIVATE' | 'SUSPEND' | 'REACTIVATE';
export interface LifecycleRequest {
  id: string;
  boutiqueId: string;
  type: LifecycleRequestType;
  status: 'SUBMITTED' | 'APPROVED' | 'REJECTED';
  requestedById: string;
  requestedByName: string;
  decidedById?: string;
  decidedByName?: string;
  reason?: string;
  decisionReason?: string;
  createdAt: string;
  decidedAt?: string;
}
export type EligibilityResult = 'SATISFAIT' | 'NON_SATISFAIT' | 'EN_ATTENTE' | 'INDISPONIBLE';
export interface EligibilityCheck {
  code: string;
  label: string;
  result: EligibilityResult;
  source: string;
}
export type DeliveryMethod = 'delivery' | 'pickup' | 'click_collect';
export type DeliveryVehicle = 'moto' | 'voiture';
export type PaymentMethod = 'cash' | 'card' | 'mobile_money' | 'credit';
export type PaymentStatus = 'pending' | 'paid' | 'partial' | 'refunded';
export type OrderStatus = 'pending' | 'confirmed' | 'preparing' | 'ready' | 'completed' | 'cancelled' | 'refunded';

/**
 * Payment destination configured per store by its admin: the merchant account
 * (Mobile Money number, card PSP reference, etc.) that receives funds for a
 * given payment method. Only staff with settings.edit for the store may edit.
 */
export interface PaymentDestination {
  id: string;
  storeId: string;
  method: PaymentMethod;
  label: string;
  // Mobile Money / bank account identifier (phone, account, PSP ref).
  accountIdentifier: string;
  accountHolderName?: string;
  // For card: PSP reference / merchant id. For cash: store till label.
  provider?: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AttributeDefinition {
  key: string;
  label: string;
  values: string[];
  filterable: boolean;
  // Rich attribute metadata (recommendation: richer dynamic attributes).
  fieldType?:
    | 'text'
    | 'textarea'
    | 'number'
    | 'select'
    | 'multiselect'
    | 'boolean'
    | 'color'
    | 'date'
    | 'url'
    | 'file'
    | 'image';
  unit?: string;
  required?: boolean;
  order?: number;
  storeVisible?: boolean;
  // When set, this attribute defines a variant axis (e.g. color, size).
  variantAxis?: boolean;
  // Group for organization (TECH-ATTRIBUTE §9).
  groupId?: string;
  // Comparable flag (TECH-ATTRIBUTE §5).
  comparable?: boolean;
  // Activation state (TECH-ATTRIBUTE §34). Defaults to true when omitted.
  active?: boolean;
  // Optional helper metadata displayed to admins and sellers.
  description?: string;
  placeholder?: string;
  defaultValue?: string;
}

export interface Store {
  id: string;
  slug: string;
  name: string;
  city: string;
  specialty: string;
  description: string;
  status: StoreStatus;
  image: string;
  subscriptionPlan: SubscriptionPlan;
  published: boolean;
  address?: string;
  phone?: string;
  openingHours?: string;
  coordinatesLabel?: string;
  lat?: number;
  lng?: number;
  verified?: boolean;
  rating?: number;
  responseRate?: number;
  avgDispatchHours?: number;
  /** Zones de service structurées, configurées par boutique. */
  deliveryZones?: DeliveryZone[];
  // M01 — administration centrale (Superadmin)
  organizationId?: string;
  code?: string;
  lifecycle?: 'BROUILLON' | 'EN_CONFIGURATION' | 'ACTIVE' | 'SUSPENDUE' | 'ARCHIVEE';
  archivedAt?: string;
  createdAt: string;
  /** Marqué true quand l'abonnement de la boutique est expiré/suspendu (masquée côté client). */
  subscriptionExpired?: boolean;
}

export interface Category {
  id: string;
  code: string;
  slug: string;
  name: string;
  parentId: string | null;
  level: number;
  status: CategoryStatus;
  order: number;
  description: string;
  seoTitle: string;
  seoDescription: string;
  metaTitle: string;
  metaDescription: string;
  bannerUrl: string;
  showInMenu: boolean;
  showOnHome: boolean;
  channels: ChannelType[];
  attributes: AttributeDefinition[];
  supportsSize?: boolean;
  // Optimistic locking version (SECURITY-TEST-CATEGORY §38).
  version?: number;
}

export interface DigitalModule {
  id: string;
  title: string;
  format: 'pdf' | 'video' | 'audio' | 'formation';
  durationLabel: string;
  sizeLabel: string;
  previewText: string;
  downloadFileName: string;
}

export interface ProductSpec {
  label: string;
  value: string;
}

export type SeasonalTag = 'rentree' | 'fetes' | 'soldes' | 'local';

export interface VolumeTier {
  minQty: number;
  unitPrice: number;
}

export interface ProductOffer {
  id: string;
  productId: string;
  storeId: string;
  storeName: string;
  storeCity: string;
  verified: boolean;
  responseRate: number;
  price: number;
  promoPrice?: number;
  stock: number;
  dispatchDays: number;
  deliveryFee: number;
  condition: 'Neuf' | 'Reconditionné certifié';
  warranty: string;
  returnPolicy: string;
}

export interface Product {
  id: string;
  storeId: string;
  categoryId: string;
  reference: string;
  sku: string;
  barcode: string;
  name: string;
  brand: string;
  brandId?: string;
  description: string;
  shortDescription?: string;
  descriptionFR?: string;
  descriptionMG?: string;
  type: ProductType;
  price: number;
  promoPrice?: number;
  promoStartAt?: string;
  promoEndAt?: string;
  discountPercent?: number;
  tvaRate: number;
  status: ProductStatus;
  published: boolean;
  isActive?: boolean;
  marketplaceVisible: boolean;
  channels: ChannelType[];
  images: string[];
  attributes: Record<string, string>;
  // Variant axes selected from category attributes (e.g. ['color', 'size']).
  variantAxes?: string[];
  isNew?: boolean;
  isBestSeller?: boolean;
  isRecommended?: boolean;
  isSponsored?: boolean;
  seasonalTag?: SeasonalTag;
  volumeTiers?: VolumeTier[];
  complementaryProductIds?: string[];
  similarProductIds?: string[];
  rating?: number;
  reviewCount?: number;
  salesCount?: number;
  warranty?: string;
  returnPolicy?: string;
  deliveryEstimate?: string;
  videoPreviewLabel?: string;
  specs?: ProductSpec[];
  digitalModules?: DigitalModule[];
  createdAt: string;
  updatedAt: string;
  // Optimistic locking version (TECH-PRODUCT).
  version?: number;
  // --- Enriched catalog engine fields (recommendations 1–4) ---
  // Purchase cost and computed margin (P1 pricing/fiscalité).
  costPrice?: number;
  wholesalePrice?: number;
  minPrice?: number;
  marginRate?: number;
  // Product condition / état.
  condition?: 'NEW' | 'USED' | 'REFURBISHED' | 'DISPLAY' | 'DAMAGED';
  // Identity / fabricant.
  manufacturer?: string;
  model?: string;
  range?: string;
  // SEO / e-commerce (P2).
  slug?: string;
  seoTitle?: string;
  seoDescription?: string;
  commercialTitle?: string;
  metaKeywords?: string[];
  // Structured warranty (P1 SAV).
  warrantyMonths?: number;
  warrantyProvider?: string;
  warrantyConditions?: string;
  // Marketplace moderation (P1).
  marketplaceOwner?: 'TECHBOUTIQUE' | 'SELLER';
  marketplaceSellerId?: string;
  marketplaceSellerName?: string;
  marketplaceCommissionRate?: number;
  marketplaceStatus?: 'DRAFT' | 'SUBMITTED' | 'UNDER_REVIEW' | 'CHANGES_REQUIRED' | 'APPROVED' | 'PUBLISHED' | 'SUSPENDED' | 'ARCHIVED';
  moderationStatus?: 'not_submitted' | 'pending' | 'approved' | 'rejected';
  moderationNote?: string;
  // Stock management (P1 stock).
  manageStock?: boolean;
  stockUnit?: 'piece' | 'unite' | 'boite' | 'carton' | 'paquet' | 'kg' | 'g' | 'litre' | 'metre' | 'rouleau' | 'autre';
  alertThreshold?: number;
  // Flags for complex types.
  requiresSerialOrLot?: boolean;
  traceabilityMode?: 'NONE' | 'SERIAL' | 'IMEI' | 'BATCH';
  rentalDays?: number;
  rentalUnit?: string;
  rentalTariff?: number;
  rentalCaution?: number;
  rentalMinDuration?: number;
  rentalMaxDuration?: number;
  bundleItems?: Array<{ productId: string; variantId?: string; quantity: number }>;
  // Service params.
  serviceDuration?: number;
  serviceMode?: 'IN_STORE' | 'ON_SITE' | 'REMOTE' | 'HYBRID';
  serviceLocation?: string;
  serviceRequiresAppointment?: boolean;
  serviceCapacity?: number;
  // Subscription params.
  subscriptionPeriod?: 'DAY' | 'WEEK' | 'MONTH' | 'QUARTER' | 'SEMESTER' | 'YEAR';
  subscriptionPrice?: number;
  subscriptionDuration?: number;
  subscriptionAutoRenew?: boolean;
  subscriptionSuspendAllowed?: boolean;
  subscriptionCancelAllowed?: boolean;
  // Digital params.
  digitalDeliveryMode?: 'DOWNLOAD' | 'LICENSE_KEY' | 'EMAIL';
  digitalLicenseKey?: string;
  digitalMaxDownloads?: number;
  digitalActivationMode?: 'MANUAL' | 'AUTOMATIC';
  // On-demand params.
  onDemandDelay?: number;
  onDemandDepositRequired?: boolean;
  onDemandDepositAmount?: number;
  // Logistics.
  weight?: number;
  length?: number;
  width?: number;
  height?: number;
  packageWeight?: number;
  packageLength?: number;
  packageWidth?: number;
  packageHeight?: number;
  fragile?: boolean;
  stackable?: boolean;
  deliveryEnabled?: boolean;
  pickupEnabled?: boolean;
  // Bundle display.
  bundlePrice?: number;
  // Channel rules.
  saleAllowed?: boolean;
  reservationAllowed?: boolean;
  creditSaleAllowed?: boolean;
  posDiscountAllowed?: boolean;
  wholesaleAllowed?: boolean;
}

export interface Brand {
  id: string;
  code: string;
  slug: string;
  name: string;
  description?: string;
  shortDescription?: string;
  logoUrl?: string;
  bannerUrl?: string;
  colorPrimary?: string;
  colorSecondary?: string;
  country?: string;
  website?: string;
  email?: string;
  phone?: string;
  address?: string;
  foundedYear?: number;
  status: 'ACTIVE' | 'INACTIVE' | 'ARCHIVED';
  featured: boolean;
  visiblePublic: boolean;
  showInNav: boolean;
  showInFilters: boolean;
  showOnProductPage: boolean;
  publicPageEnabled: boolean;
  sortOrder: number;
  metaTitle?: string;
  metaDescription?: string;
  createdAt: string;
  updatedAt: string;
  version?: number;
}

export interface BrandRange {
  id: string;
  brandId: string;
  code: string;
  slug: string;
  name: string;
  type: 'RANGE' | 'COLLECTION' | 'SERIES' | 'FAMILY';
  description?: string;
  shortDescription?: string;
  logoUrl?: string;
  bannerUrl?: string;
  colorPrimary?: string;
  colorSecondary?: string;
  status: 'ACTIVE' | 'INACTIVE' | 'ARCHIVED';
  featured: boolean;
  visiblePublic: boolean;
  showInFilters: boolean;
  showInNav: boolean;
  publicPageEnabled: boolean;
  sortOrder: number;
  metaTitle?: string;
  metaDescription?: string;
  startDate?: string;
  endDate?: string;
  createdAt: string;
  updatedAt: string;
  version?: number;
}

export interface CatalogSetting {
  key: string;
  section: string;
  value: unknown;
  valueType: 'STRING' | 'NUMBER' | 'BOOLEAN' | 'ENUM' | 'JSON' | 'STRING_ARRAY';
  defaultValue: unknown;
  source: 'SYSTEM' | 'TENANT';
  sensitive: boolean;
  public: boolean;
  locked: boolean;
  overridable: boolean;
  version?: number;
  updatedAt?: string;
}

export interface CatalogImportJob {
  id: string;
  tenantId: string;
  entityType: string;
  status: 'UPLOADED' | 'MAPPED' | 'VALIDATED' | 'SIMULATED' | 'QUEUED' | 'RUNNING' | 'COMPLETED' | 'COMPLETED_WITH_ERRORS' | 'FAILED' | 'CANCELLED';
  fileName?: string;
  totalRows: number;
  validRows: number;
  errorRows: number;
  createdRows: number;
  updatedRows: number;
  skippedRows: number;
  progress: number;
  dryRun: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CatalogExportJob {
  id: string;
  tenantId: string;
  entityType: string;
  status: 'PENDING' | 'QUEUED' | 'RUNNING' | 'COMPLETED' | 'FAILED' | 'CANCELLED' | 'EXPIRED';
  format: string;
  rowCount: number;
  fileName?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ProductVariant {
  id: string;
  productId: string;
  storeId: string;
  sku: string;
  barcode: string;
  name: string;
  color: string;
  size?: string;
  storage?: string;
  ram?: string;
  price: number;
  promoPrice?: number;
  status: VariantStatus;
  attributes: Record<string, string>;
}

export interface StockRecord {
  id: string;
  productId: string;
  variantId: string;
  storeId: string;
  available: number;
  reserved: number;
  incoming: number;
  blocked: number;
  alertThreshold: number;
}

export interface StockMovement {
  id: string;
  productId: string;
  variantId: string;
  storeId: string;
  type: 'in' | 'out' | 'adjustment' | 'transfer';
  quantity: number;
  reference: string;
  note: string;
  userId: string;
  userName: string;
  createdAt: string;
  // For transfers: the source store the stock left (the movement's own storeId
  // is the destination that received it). Null for non-transfer movements.
  transferFromStoreId?: string;
  // Groups the two legs (out + in) of a single transfer together.
  transferGroupId?: string;
}

/** Ordered media (images, documents, videos) attached to a product or variant (P1 médias). */
export interface ProductMedia {
  id: string;
  productId: string;
  variantId?: string;
  storeId: string;
  kind: 'image' | 'document' | 'video';
  url: string;
  fileName?: string;
  mimeType?: string;
  sizeBytes?: number;
  alt?: string;
  order: number;
  isPrimary?: boolean;
  createdAt: string;
}

/** Supplier + procurement data for a product (P1 fournisseurs/approvisionnement). */
export interface SupplierProduct {
  id: string;
  productId: string;
  storeId: string;
  supplierName: string;
  supplierReference?: string;
  leadTimeDays?: number;
  minOrderQuantity?: number;
  purchasePrice?: number;
  isPrimary?: boolean;
  createdAt: string;
  updatedAt: string;
}

/** Physical inventory location within a store (warehouse, shelf, aisle) (P1 stock multi-emplacements). */
export interface InventoryLocation {
  id: string;
  storeId: string;
  name: string;
  code: string;
  kind: 'warehouse' | 'shelf' | 'aisle' | 'counter' | 'other';
  parentId?: string;
  active: boolean;
  createdAt: string;
}

/** Unique serial number or lot/batch for traceability (P1 séries/IMEI/lots). */
export interface StockLot {
  id: string;
  productId: string;
  variantId: string;
  storeId: string;
  kind: 'serial' | 'lot';
  code: string;
  lotNumber?: string;
  expiresAt?: string;
  status: 'available' | 'reserved' | 'sold' | 'returned' | 'scrapped';
  orderId?: string;
  createdAt: string;
}

/** Before/after price history entry for auditability (P1 prix/fiscalité). */
export interface ProductPriceHistory {
  id: string;
  productId: string;
  variantId?: string;
  field: 'price' | 'promoPrice' | 'costPrice' | 'wholesalePrice' | 'tvaRate';
  oldValue: number;
  newValue: number;
  reason?: string;
  actorId: string;
  actorName: string;
  createdAt: string;
}

/** Per-channel publication state (P1 canaux / marketplace). */
export interface ProductPublication {
  id: string;
  productId: string;
  channel: ChannelType;
  storeId: string;
  published: boolean;
  visibility: 'public' | 'private' | 'unlisted';
  moderationStatus?: 'not_submitted' | 'pending' | 'approved' | 'rejected';
  publishedAt?: string;
  updatedAt: string;
}

export interface CustomerAddress {
  id: string;
  label: string;
  street: string;
  city: string;
  postalCode: string;
  isDefault: boolean;
  isBilling?: boolean;
}

export interface CustomerContact {
  id: string;
  customerId: string;
  type: 'PHONE' | 'EMAIL';
  label?: string;
  value: string;
  normalizedValue?: string;
  isPrimary: boolean;
  isVerified?: boolean;
  notificationsAllowed?: boolean;
  createdAt: string;
}

export interface Customer {
  id: string;
  code?: string;
  type: CustomerType;
  name: string;
  firstName?: string;
  lastName?: string;
  companyName?: string;
  email: string;
  phone: string;
  addresses: CustomerAddress[];
  storeIds: string[];
  primaryStoreId?: string;
  status: CustomerStatus;
  source?: string;
  notes: string;
  creditBalance: number;
  totalSpent: number;
  orderCount: number;
  blockedAt?: string;
  blockedReason?: string;
  archivedAt?: string;
  version?: number;
  createdAt: string;
  updatedAt?: string;
}

export interface OrderItem {
  id: string;
  productId: string;
  variantId: string;
  storeId: string;
  productName: string;
  variantName: string;
  sku: string;
  quantity: number;
  unitPrice: number;
  originalUnitPrice?: number;
  tvaRate: number;
  subtotal: number;
}

export interface OrderStoreAllocation {
  storeId: string;
  storeName: string;
  subtotal: number;
  status: OrderStatus;
  itemsCount: number;
}

export interface PaymentRecord {
  id: string;
  orderId: string;
  idempotencyKey: string;
  method: PaymentMethod;
  amount: number;
  status: 'confirmed' | 'refunded';
  reference: string;
  createdAt: string;
}

export interface DeliveryTrackingLocation {
  orderId: string;
  orderNumber: string;
  status: OrderStatus;
  shipped: boolean;
  lat: number;
  lng: number;
  origin: { lat: number; lng: number; label: string };
  destination: { lat: number; lng: number; label: string };
  courierName: string;
  courierPhone: string;
  vehicleLabel: string;
  deliveryVehicle?: DeliveryVehicle;
  etaMinutes: number;
  progressPercent: number;
  currentAddressLabel: string;
  lastUpdatedAt: string;
}

export interface DeliveryZone {
  id: string;
  name: string;
  city?: string;
  region?: string;
  serviceMinutes: number;
  active: boolean;
  /** Zone de repli, utilisée lorsqu'aucune zone locale ne correspond. */
  fallback?: boolean;
}

export type ShipmentStatus =
  | 'ready_for_dispatch'
  | 'handed_to_carrier'
  | 'in_transit'
  | 'delivered'
  | 'delivery_failed'
  | 'cancelled';

export interface ShipmentEvent {
  id: string;
  status: ShipmentStatus;
  occurredAt: string;
  actorId: string;
  actorName: string;
  note?: string;
  locationLabel?: string;
}

export interface DeliveryProof {
  type: 'otp' | 'signature' | 'photo';
  /** Référence d'un actif privé ou identifiant de validation, jamais une image encodée. */
  reference: string;
  capturedAt: string;
  capturedById: string;
}

export interface Shipment {
  id: string;
  trackingNumber: string;
  orderId: string;
  storeId: string;
  storeName: string;
  zoneId?: string;
  carrierName?: string;
  carrierKey?: string;
  externalReference?: string;
  courierName?: string;
  status: ShipmentStatus;
  expectedDeliveryAt?: string;
  createdAt: string;
  updatedAt: string;
  /** Journal append-only des étapes de transport. */
  events: ShipmentEvent[];
  deliveryProof?: DeliveryProof;
}

export interface Order {
  id: string;
  orderNumber: string;
  idempotencyKey: string;
  checkoutGroupId?: string;
  boutiqueId?: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  customerEmail?: string;
  deliveryMethod: DeliveryMethod;
  deliveryVehicle?: DeliveryVehicle;
  deliveryAddress: string;
  billingAddress?: string;
  pickupStoreId?: string;
  pickupStoreName?: string;
  items: OrderItem[];
  storeAllocations: OrderStoreAllocation[];
  subtotalAmount?: number;
  discountAmount?: number;
  promoCode?: string;
  shippingFee?: number;
  totalAmount: number;
  estimatedDeliveryDate?: string;
  cashOnDelivery?: boolean;
  notificationChannels?: {
    email: boolean;
    sms: boolean;
    whatsapp: boolean;
  };
  b2bQuoteId?: string;
  deliveryRating?: {
    rating: number;
    comment: string;
    createdAt: string;
  };
  trackingLocation?: DeliveryTrackingLocation;
  /** Une commande peut être préparée et expédiée par plusieurs boutiques. */
  shipments?: Shipment[];
  paymentStatus: PaymentStatus;
  status: OrderStatus;
  /** Horodatages métier immuables utilisés pour le suivi opérationnel des SLA. */
  operationalTimestamps?: {
    confirmedAt?: string;
    preparingAt?: string;
    readyAt?: string;
    completedAt?: string;
    cancelledAt?: string;
  };
  source: 'marketplace' | 'pos' | 'b2b';
  createdAt: string;
}

export interface PosSession {
  id: string;
  storeId: string;
  cashierId: string;
  cashierName: string;
  openedAt: string;
  closedAt: string | null;
  openingFloat: number;
  closingFloat: number | null;
  salesCount: number;
  totalCash: number;
  totalCard: number;
  totalMobileMoney: number;
  totalCredit: number;
  status: 'open' | 'closed';
}

export interface StaffUser {
  id: string;
  name: string;
  email: string;
  role: StaffRole;
  storeIds: string[];
  sellerId?: string | null;
  permissions: Permission[];
  active: boolean;
  passwordHash: string;
}

export type PublicStaffUser = Omit<StaffUser, 'passwordHash'>;

export interface StaffSessionRecord {
  id: string;
  userId: string;
  role: StaffRole;
  deviceLabel: string;
  ipAddress: string;
  createdAt: string;
  lastSeenAt: string;
  revokedAt: string | null;
}

export type SubscriptionPlan = 'trial' | 'essentiel' | 'professionnel' | 'entreprise';

export type SubscriptionStatus = 'trial' | 'active' | 'past_due' | 'suspended';

export const VALID_SUBSCRIPTION_PLANS: SubscriptionPlan[] = ['trial', 'essentiel', 'professionnel', 'entreprise'];
export const VALID_SUBSCRIPTION_STATUSES: SubscriptionStatus[] = ['trial', 'active', 'past_due', 'suspended'];

export interface SubscriptionPlanCatalog {
  plan: SubscriptionPlan;
  label: string;
  monthlyFee: number;
  annualFee: number;
  quotaUsers: number;
  quotaProducts: number | null;
  quotaSales: number | null;
  trialDays: number;
  description: string;
}

export const SUBSCRIPTION_PLAN_CATALOG: SubscriptionPlanCatalog[] = [
  {
    plan: 'trial',
    label: 'Essai 30 jours',
    monthlyFee: 0,
    annualFee: 0,
    quotaUsers: 1,
    quotaProducts: 30,
    quotaSales: 50,
    trialDays: 30,
    description: 'Essai gratuit : 1 utilisateur, 30 produits, 50 ventes cumulées.',
  },
  {
    plan: 'essentiel',
    label: 'Essentiel',
    monthlyFee: 19000,
    annualFee: 190000,
    quotaUsers: 2,
    quotaProducts: 500,
    quotaSales: null,
    trialDays: 0,
    description: '2 utilisateurs, 500 produits, ventes sans quota métier.',
  },
  {
    plan: 'professionnel',
    label: 'Professionnel',
    monthlyFee: 39000,
    annualFee: 390000,
    quotaUsers: 5,
    quotaProducts: 5000,
    quotaSales: null,
    trialDays: 0,
    description: '5 utilisateurs, 5 000 produits, achats fournisseurs, rapports avancés.',
  },
  {
    plan: 'entreprise',
    label: 'Entreprise',
    monthlyFee: 79000,
    annualFee: 790000,
    quotaUsers: 15,
    quotaProducts: null,
    quotaSales: null,
    trialDays: 0,
    description: '15 utilisateurs, catalogue illimité, multi-dépôts, support prioritaire.',
  },
];

export function getSubscriptionPlanCatalog(plan: SubscriptionPlan): SubscriptionPlanCatalog | undefined {
  return SUBSCRIPTION_PLAN_CATALOG.find((p) => p.plan === plan);
}

export interface SubscriptionRecord {
  id: string;
  storeId: string;
  storeName: string;
  plan: SubscriptionPlan;
  cycle?: 'monthly' | 'annual';
  monthlyFee: number;
  annualFee?: number;
  status: SubscriptionStatus;
  renewalDate: string;
  trialEndsAt?: string;
  quotaUsers: number;
  quotaProducts: number | null;
  quotaSales: number | null;
  quotaUsedUsers?: number;
  quotaUsedProducts?: number;
  quotaUsedSales?: number;
  // Payment destination / note for monthly billing (optional).
  billingNote?: string;
  createdAt: string;
  updatedAt: string;
}

// M03 — Commande de souscription (idempotente, prix serveur)
export interface SubscriptionOrder {
  id: string;
  storeId: string;
  storeName: string;
  plan: SubscriptionPlan;
  cycle: 'monthly' | 'annual';
  amount: number;
  currency: string;
  status: 'CREATED' | 'CONFIRMED' | 'CANCELLED';
  idempotencyKey?: string;
  consent: boolean;
  createdAt: string;
}

// M03 — Consommation des quotas
export interface QuotaUsage {
  storeId: string;
  period: string;
  users: { used: number; limit: number };
  products: { used: number; limit: number | null };
  sales: { used: number; limit: number | null };
  updatedAt: string;
}

// M03 — Facturation SaaS
export type InvoiceStatus = 'EMISE' | 'PARTIELLEMENT_PAYEE' | 'PAYEE' | 'EN_RETARD' | 'ANNULEE_PAR_AVOIR';
export interface InvoiceLine {
  label: string;
  amount: number;
}
export interface SaaSInvoice {
  id: string;
  number: string;
  storeId: string;
  storeName: string;
  customerName?: string;
  period: string;
  lines: InvoiceLine[];
  subtotal: number;
  tax: number;
  total: number;
  currency: string;
  status: InvoiceStatus;
  issuedAt: string;
  dueAt: string;
}
export interface SaaSPayment {
  id: string;
  invoiceId: string;
  storeId: string;
  amount: number;
  currency: string;
  method: string;
  reference: string;
  status: 'CONFIRME' | 'EN_ATTENTE' | 'ECHOUE';
  idempotencyKey?: string;
  createdAt: string;
}
export interface CreditNote {
  id: string;
  invoiceId: string;
  storeId: string;
  amount: number;
  reason: string;
  createdAt: string;
}
export interface Promotion {
  id: string;
  code: string;
  percent: number;
  active: boolean;
  expiresAt?: string;
  createdAt: string;
}
export interface OutboxEvent {
  id: string;
  topic: string;
  payload: Record<string, unknown>;
  status: 'PENDING' | 'SENT';
  createdAt: string;
}

// M03 — Inbox webhook (anti-rejeu, signature)
export interface SaaSBillingEventInbox {
  id: string;
  provider: string;
  eventId: string;
  payloadHash: string;
  status: 'PROCESSED' | 'IGNORED';
  createdAt: string;
}

// M03 — Devises (taux indicatifs, base MGA)
export const CURRENCY_RATES: Record<string, number> = { MGA: 1, EUR: 0.00022, USD: 0.00024 };
export function convertCurrency(amount: number, from: string, to: string): number {
  const fromRate = CURRENCY_RATES[from] ?? 1;
  const toRate = CURRENCY_RATES[to] ?? 1;
  return Math.round((amount / fromRate) * toRate * 100) / 100;
}

// M06 — Délégation temporaire de permissions
export interface AccessDelegation {
  id: string;
  boutiqueId: string;
  grantorId: string;
  grantorName: string;
  granteeId: string;
  granteeName: string;
  permissions: string[];
  startsAt: string;
  endsAt: string;
  status: 'ACTIVE' | 'REVOKED' | 'EXPIRED';
  reason: string;
  createdAt: string;
}

// M00 — Media sécurisé (vidéo / PDF / formation) : upload admin, download sur paiement vérifié
export type MediaType = 'VIDEO' | 'PDF' | 'FORMATION';
export interface MediaAsset {
  id: string;
  storeId: string;
  productId?: string;
  type: MediaType;
  title: string;
  fileName: string;
  mimeType: string;
  size: number;
  requiresPayment: boolean;
  status: 'ACTIVE' | 'DISABLED';
  createdAt: string;
  /** Private object-store pathname. Never expose this field in public listings. */
  storageKey?: string;
}

// M13 — Paiements Mobile Money / Carte (validation caisse → admin → propriétaire)
export type PayMethod = 'MVOLA' | 'ORANGE_MONEY' | 'AIRTEL_MONEY' | 'CARD';
export type PaymentRequestStatus =
  | 'SUBMITTED'
  | 'CASHIER_VERIFIED'
  | 'ADMIN_APPROVED'
  | 'OWNER_APPROVED'
  | 'CONFIRMED'
  | 'REJECTED';
export interface PaymentEvent {
  step: PaymentRequestStatus;
  actorId: string;
  actorName: string;
  at: string;
}
export interface PaymentRequest {
  id: string;
  storeId: string;
  orderId?: string;
  orderNumber?: string;
  customerId?: string;
  amount: number;
  currency: string;
  method: PayMethod;
  reference: string;
  smsProof?: string;
  beneficiaryPhone?: string;
  beneficiaryName?: string;
  payerPhone?: string;
  payerName?: string;
  simRegisteredName?: string;
  idempotencyKey?: string;
  status: PaymentRequestStatus;
  submittedById?: string;
  cashierVerifiedById?: string;
  adminApprovedById?: string;
  ownerApprovedById?: string;
  confirmedById?: string;
  confirmedAt?: string;
  rejectedById?: string;
  rejectReason?: string;
  history?: PaymentEvent[];
  createdAt: string;
  updatedAt: string;
}

// M14 — Livraison (suivi temps réel client)
export interface Delivery {
  id: string;
  orderId: string;
  storeId: string;
  livreurId: string;
  livreurName: string;
  status: 'PENDING' | 'PICKED_UP' | 'IN_TRANSIT' | 'DELIVERED';
  lat?: number;
  lng?: number;
  etaMinutes?: number;
  createdAt: string;
  updatedAt: string;
}

// M14 — Panier global / commandes par boutique
export interface CheckoutGroup {
  id: string;
  reference: string;
  clientId: string;
  idempotencyKey?: string;
  orderIds: string[];
  createdAt: string;
}
export type PaymentAttemptStatus = 'INITIATED' | 'DECLARED' | 'UNDER_REVIEW' | 'CONFIRMED' | 'REJECTED';
export interface PaymentAttempt {
  id: string;
  orderId: string;
  boutiqueId: string;
  provider: string;
  amount: number;
  currency: string;
  beneficiary: string;
  status: PaymentAttemptStatus;
  reference?: string;
  evidence?: string;
  rejectReason?: string;
  createdAt: string;
  updatedAt: string;
}

// M03 — Bibliothèque numérique
export interface DigitalAsset {
  id: string;
  boutiqueId: string;
  productId: string;
  title: string;
  type: 'PDF' | 'VIDEO' | 'AUDIO' | 'ZIP' | 'FORMATION';
  fileName: string;
  mimeType: string;
  size: number;
  contentBase64: string;
  storageKey?: string;
  createdAt: string;
}
export interface DigitalEntitlement {
  id: string;
  clientId: string;
  boutiqueId: string;
  productId: string;
  orderId: string;
  status: 'ACTIVE' | 'REVOKED' | 'EXPIRED';
  grantedAt: string;
}
export interface LearningProgress {
  entitlementId: string;
  contentId: string;
  positionSeconds: number;
  completionPercent: number;
  updatedAt: string;
}

export interface AuditLog {
  id: string;
  entityType:
    | 'product'
    | 'category'
    | 'brand'
    | 'range'
    | 'stock'
    | 'order'
    | 'shipment'
    | 'payment'
    | 'customer'
    | 'user'
    | 'store'
    | 'subscription'
    | 'pos'
    | 'promotion'
    | 'exploitant';
  entityId: string;
  action: string;
  actorId: string;
  actorName: string;
  storeId: string | null;
  summary: string;
  createdAt: string;
}

export interface CatalogSnapshot {
  version: string;
  generatedAt: string;
  stores: Store[];
  categories: Category[];
  products: Product[];
  variants: ProductVariant[];
  stock: StockRecord[];
  offers?: ProductOffer[];
  settings: {
    hideOutOfStock: boolean;
  };
}

export interface SearchQueryParams {
  query?: string;
  categorySlug?: string;
  storeSlug?: string;
  city?: string;
  fastDeliveryOnly?: boolean;
  seasonalTag?: SeasonalTag;
  brand?: string;
  minPrice?: number;
  maxPrice?: number;
  inStockOnly?: boolean;
  promoOnly?: boolean;
  newOnly?: boolean;
  minRating?: number;
  color?: string;
  size?: string;
  storage?: string;
  ram?: string;
  productType?: ProductType;
  attributeKey?: string;
  attributeValue?: string;
  sort?: 'relevance' | 'newest' | 'price_asc' | 'price_desc' | 'best_selling' | 'top_rated';
  page?: number;
  pageSize?: number;
  hideOutOfStock?: boolean;
}

export interface EnrichedProduct {
  product: Product;
  store: Store;
  category: Category;
  variants: ProductVariant[];
  totalAvailableStock: number;
  minPrice: number;
  maxPrice: number;
  originalMinPrice: number;
  discountPercent: number;
  rating: number;
  reviewCount: number;
  salesCount: number;
  score: number;
}

export interface PromoCode {
  code: string;
  label: string;
  discountPercent?: number;
  fixedDiscount?: number;
  freeShipping?: boolean;
  minAmount?: number;
  active: boolean;
}

export type PromoCampaignKind = 'campaign' | 'flash_sale';
export type PromoCampaignLifecycle = 'active' | 'scheduled' | 'paused' | 'ended';

export interface PromoCampaign {
  id: string;
  title: string;
  kind: PromoCampaignKind;
  promoCode?: string;
  discountLabel: string;
  discountPercent?: number;
  storeIds: string[];
  channel: 'all' | ChannelType;
  startDate: string;
  endDate: string;
  active: boolean;
  description?: string;
  createdBy?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ProductReview {
  id: string;
  productId: string;
  customerId: string;
  authorName: string;
  rating: number;
  title: string;
  comment: string;
  verifiedPurchase: boolean;
  photos?: string[];
  helpfulCount?: number;
  helpfulVoterIds?: string[];
  hasVotedHelpful?: boolean;
  isOwner?: boolean;
  updatedAt?: string;
  createdAt: string;
}

export interface ProductQuestion {
  id: string;
  productId: string;
  storeId: string;
  authorName: string;
  question: string;
  answer?: string;
  answeredBy?: string;
  createdAt: string;
}

export interface LoyaltyTransaction {
  id: string;
  clientId: string;
  orderId?: string;
  orderNumber?: string;
  amountAr: number;
  points: number;
  type: 'earn' | 'reversal';
  description: string;
  createdAt: string;
}

export interface ClientAccount {
  id: string;
  customerId: string;
  name: string;
  email: string;
  phone: string;
  emailVerified: boolean;
  phoneVerified: boolean;
  passwordHash: string;
  loyaltyPoints: number;
  favoriteProductIds: string[];
  favoriteStoreIds: string[];
  preferences: {
    emailPromos: boolean;
    smsOrders: boolean;
    digitalReleases: boolean;
    newsletter: boolean;
  };
  createdAt: string;
}

export type PublicClientAccount = Omit<ClientAccount, 'passwordHash'>;

export interface ClientSessionRecord {
  id: string;
  clientId: string;
  deviceLabel: string;
  ipAddress: string;
  createdAt: string;
  lastSeenAt: string;
  revokedAt: string | null;
}

export interface SupportTicket {
  id: string;
  clientId?: string;
  storeId?: string;
  orderId?: string;
  customerName: string;
  customerContact: string;
  subject: string;
  message: string;
  category: 'sav' | 'seller_contact' | 'delivery' | 'billing';
  status: 'open' | 'replied' | 'resolved';
  replies: { author: string; message: string; createdAt: string }[];
  createdAt: string;
}

export interface ReturnRequest {
  id: string;
  clientId?: string;
  orderId: string;
  orderNumber: string;
  itemSummary: string;
  reason: string;
  status: 'requested' | 'approved' | 'refunded' | 'rejected';
  createdAt: string;
  decidedAt?: string;
  decidedById?: string;
  decisionReason?: string;
  shipmentId?: string;
  returnReceivedAt?: string;
  returnReceivedById?: string;
}

export interface QuoteRequest {
  id: string;
  clientId?: string;
  storeId?: string;
  companyOrName: string;
  contact: string;
  itemsSummary: string;
  notes: string;
  status: 'submitted' | 'quoted' | 'accepted';
  estimatedAmount?: number;
  createdAt: string;
}

export interface ClientNotification {
  id: string;
  clientId: string;
  title: string;
  message: string;
  type: 'order' | 'promo' | 'support' | 'digital';
  read: boolean;
  createdAt: string;
}

export interface DigitalLibraryEntry {
  productId: string;
  productName: string;
  storeName: string;
  orderNumber: string;
  purchasedAt: string;
  type: ProductType;
  image: string;
  modules: DigitalModule[];
  progressPercent: number;
  completedModuleIds: string[];
  lastVideoModuleId?: string;
  lastPlaybackSeconds?: number;
}

export interface DownloadLog {
  id: string;
  clientId: string;
  productId: string;
  moduleId: string;
  fileName: string;
  downloadedAt: string;
}

export interface FaqItem {
  id: string;
  category: string;
  question: string;
  answer: string;
}

export interface StockReservation {
  id: string;
  cartSessionKey: string;
  variantId: string;
  quantity: number;
  expiresAt: string;
}

export interface ContentReport {
  id: string;
  targetType: 'product' | 'review' | 'store';
  targetId: string;
  reason: string;
  details: string;
  reporterContact?: string;
  status: 'open' | 'reviewed';
  createdAt: string;
}

export interface AfterSalesCase {
  id: string;
  clientId?: string;
  orderId: string;
  orderNumber: string;
  storeId?: string;
  storeName?: string;
  type: 'return' | 'exchange' | 'repair' | 'dispute';
  itemSummary: string;
  reason: string;
  status: 'open' | 'in_review' | 'approved' | 'resolved' | 'rejected';
  messages: { id: string; senderRole: 'client' | 'store' | 'support'; senderName: string; body: string; createdAt: string }[];
  createdAt: string;
}

export type OrderFrequency = 'ponctuelle' | 'mensuelle' | 'trimestrielle';

export interface B2BQuoteOffer {
  id: string;
  rfqId: string;
  storeId: string;
  storeName: string;
  unitPrice: number;
  moq: number;
  leadTimeDays: number;
  shippingFee: number;
  warranty: string;
  paymentTerms: string;
  validUntil: string;
  note?: string;
  status: 'proposed' | 'accepted' | 'declined';
  createdAt: string;
}

export interface B2BMessage {
  id: string;
  rfqId: string;
  senderRole: 'buyer' | 'seller';
  senderName: string;
  storeId?: string;
  body: string;
  createdAt: string;
}

export interface B2BRfqRequest {
  id: string;
  rfqNumber: string;
  clientId?: string;
  customerId?: string;
  companyOrName: string;
  contact: string;
  productId?: string;
  productName?: string;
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
  status: 'open' | 'quoted' | 'negotiating' | 'converted' | 'cancelled';
  offers: B2BQuoteOffer[];
  messages: B2BMessage[];
  convertedOrderId?: string;
  convertedOrderNumber?: string;
  createdAt: string;
}

export interface SearchAnalyticsSummary {
  totalSearches: number;
  zeroResultCount: number;
  zeroResultRate: number;
  topZeroQueries: { query: string; count: number }[];
}

// ============================================================================
// Types B2B — Pricing et Approbations (SECURITY-WORKFLOW-PRODUCT §20-21)
// ============================================================================

export type B2BRole = 'BUYER' | 'APPROVER' | 'ADMIN_COMPANY';

export type PaymentTerms = 'PREPAY' | 'NET_7' | 'NET_15' | 'NET_30' | 'NET_60' | 'NET_90';

export type CompanyAccountStatus = 'ACTIVE' | 'SUSPENDED' | 'ARCHIVED';

export type PriceTier = {
  minQty: number;
  maxQty?: number;
  unitPrice: number;
  currency: string;
};

/**
 * Accord de prix négocié entre un client B2B et un produit/variante.
 * Permet de surcharger le prix public par des tarifs contractuels.
 */
export interface CustomerPriceAgreement {
  id: string;
  customerId: string;
  productId: string;
  variantId?: string | null;
  price: number;
  currency: string;
  validFrom: string;
  validUntil: string | null;
  minOrderQty: number;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

/**
 * Compte client entreprise (corporate) avec conditions commerciales spécifiques.
 */
export interface B2BCustomerAccount {
  id: string;
  legalName: string;
  tradeName: string;
  taxId: string;
  billingEmail: string;
  paymentTerms: PaymentTerms;
  creditLimit: number;
  currentBalance: number;
  allowedUserIds: string[];
  priceListId?: string | null;
  defaultCurrency: string;
  status: CompanyAccountStatus;
  createdAt: string;
  updatedAt: string;
}

/**
 * Utilisateur rattaché à un compte entreprise B2B.
 * Hiérarchie interne à l'entreprise cliente.
 */
export interface B2BCompanyUser {
  id: string;
  companyAccountId: string;
  staffUserId: string;
  role: B2BRole;
  canApproveUpTo?: number | null; // plafond d'approbation en devise par défaut
  active: boolean;
  createdAt: string;
}

/**
 * Règle d'approbation multi-niveaux pour une entité métier.
 * Détermine qui doit valider une action selon un seuil.
 */
export interface ApprovalRule {
  id: string;
  entityType: 'product' | 'price' | 'order' | 'discount' | 'stock';
  conditionField: string;
  conditionOperator: 'gt' | 'gte' | 'lt' | 'lte' | 'eq';
  conditionValue: number;
  requiredRoles: StaffRole[];
  minApprovers: number;
  excludesSameUser: boolean;
  active: boolean;
  createdAt: string;
}

/**
 * Demande d'approbation en attente de validation.
 */
export interface ApprovalRequest {
  id: string;
  entityType: 'product' | 'price' | 'order' | 'discount' | 'stock';
  entityId: string;
  requestedBy: string;
  requestedByRole: StaffRole;
  companyAccountId?: string | null;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED';
  approvers: Approval[];
  createdAt: string;
  decidedAt?: string | null;
  decisionNote?: string | null;
}

/**
 * Décision d'un approbateur sur une demande.
 */
export interface Approval {
  id: string;
  requestId: string;
  approverId: string;
  approverRole: StaffRole;
  decision: 'APPROVED' | 'REJECTED';
  comment?: string | null;
  decidedAt: string;
}

/**
 * Résultat de résolution de prix B2B.
 */
export interface B2bPriceResolution {
  unitPrice: number;
  currency: string;
  source: 'customer_agreement' | 'volume_tier' | 'public';
  agreementId?: string | null;
  discountPercent?: number | null;
  appliedToQuantity: number;
}

/**
 * Résultat de vérification d'éligibilité à l'approbation.
 */
export interface ApprovalEligibility {
  requiresApproval: boolean;
  requiredRoles: StaffRole[];
  minApprovers: number;
  currentApprovers: string[];
  canRequesterApprove: boolean;
  separationOfDutyViolation: boolean;
}
