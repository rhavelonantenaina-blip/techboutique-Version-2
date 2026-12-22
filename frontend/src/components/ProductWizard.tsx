import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  Info,
  Save,
  Send,
  X,
} from 'lucide-react';
import type {
  Category,
  Product,
  ProductType,
  ProductVariant,
  PublicStaffUser,
  Store,
} from '../../../shared/types.ts';
import {
  generateVariantCombinations,
  validateProductCompleteness,
} from '../../../shared/rules.ts';

type WizardMode = 'quick' | 'full';

type SectionId =
  | 'type'
  | 'essential'
  | 'pricing'
  | 'operations'
  | 'channels'
  | 'summary';

interface WizardSection {
  id: SectionId;
  label: string;
  title: string;
  subtitle: string;
  stepIndexes: number[];
}

const QUICK_SECTIONS: WizardSection[] = [
  {
    id: 'type',
    label: 'Type',
    title: 'Type de produit',
    subtitle: 'Choisissez la nature de l’article pour adapter les champs du formulaire.',
    stepIndexes: [0],
  },
  {
    id: 'essential',
    label: 'Informations',
    title: 'Informations principales',
    subtitle: 'Renseignez l’identité du produit, sa catégorie et ses visuels.',
    stepIndexes: [1, 2, 3],
  },
  {
    id: 'pricing',
    label: 'Prix & Stock',
    title: 'Tarification et stock',
    subtitle: 'Définissez le prix de vente, la TVA et les quantités disponibles.',
    stepIndexes: [4, 5, 6],
  },
  {
    id: 'summary',
    label: 'Publication',
    title: 'Vérification et publication',
    subtitle: 'Contrôlez le récapitulatif avant d’enregistrer ou de publier.',
    stepIndexes: [15],
  },
];

const FULL_SECTIONS: WizardSection[] = [
  {
    id: 'type',
    label: 'Type',
    title: 'Type de produit',
    subtitle: 'Choisissez la nature de l’article pour adapter le parcours.',
    stepIndexes: [0],
  },
  {
    id: 'essential',
    label: 'Fiche & Médias',
    title: 'Fiche produit, médias et attributs',
    subtitle: 'Complétez les informations générales, photos et caractéristiques requises.',
    stepIndexes: [1, 2, 3],
  },
  {
    id: 'pricing',
    label: 'Prix & Variantes',
    title: 'Prix, marges et variantes',
    subtitle: 'Configurez la tarification, la fiscalité et les déclinaisons.',
    stepIndexes: [4, 5],
  },
  {
    id: 'operations',
    label: 'Stock & Logistique',
    title: 'Stock, traçabilité et logistique',
    subtitle: 'Gérez l’inventaire, les numéros de série, le fournisseur, la garantie et l’expédition.',
    stepIndexes: [6, 7, 8, 9, 10, 11],
  },
  {
    id: 'channels',
    label: 'Diffusion',
    title: 'Boutique, marketplace et canaux',
    subtitle: 'Optimisez le référencement et sélectionnez les canaux de vente actifs.',
    stepIndexes: [12, 13, 14],
  },
  {
    id: 'summary',
    label: 'Résumé',
    title: 'Vérification et publication',
    subtitle: 'Contrôlez l’ensemble des données avant d’enregistrer ou publier.',
    stepIndexes: [15],
  },
];

const PRODUCT_TYPES: {
  value: ProductType;
  label: string;
  description: string;
  manageStock: boolean;
  hasVariants: boolean;
}[] = [
  { value: 'physical', label: 'Produit physique', description: 'Article stocké et livrable', manageStock: true, hasVariants: false },
  { value: 'variant', label: 'Produit avec variantes', description: 'Décliné en tailles, couleurs…', manageStock: true, hasVariants: true },
  { value: 'service', label: 'Service', description: 'Prestation ou intervention', manageStock: false, hasVariants: false },
  { value: 'subscription', label: 'Abonnement', description: 'Facturation récurrente', manageStock: false, hasVariants: false },
  { value: 'digital', label: 'Produit numérique', description: 'Téléchargement ou licence', manageStock: false, hasVariants: false },
  { value: 'bundle', label: 'Pack / Bundle', description: 'Lot d’articles regroupés', manageStock: true, hasVariants: false },
  { value: 'on_demand', label: 'Sur commande', description: 'Commandé au fournisseur', manageStock: false, hasVariants: false },
  { value: 'rental', label: 'Produit louable', description: 'Location avec caution', manageStock: true, hasVariants: false },
];

function formatPriceAr(value: string): string {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return '—';
  return `${Math.round(num).toLocaleString('fr-FR')} Ar`;
}

const inputCls =
  'w-full rounded-xl border border-slate-200 bg-[#F8FAFC] px-3.5 py-2.5 text-sm text-[#0A2540] placeholder:text-slate-400 transition-colors focus:border-[#2B4EA2] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#2B4EA2]/15';

const labelCls = 'mb-1.5 block text-xs font-semibold text-slate-700';

const sectionDividerCls = 'border-t border-slate-100 pt-5 mt-5';

interface ProductWizardProps {
  staffUser: PublicStaffUser;
  stores: Store[];
  categories: Category[];
  onSave: (
    product: Partial<Product>,
    variants: Partial<ProductVariant>[],
    initialStock: number,
  ) => Promise<void>;
  onCancel: () => void;
}

export function ProductWizard({
  staffUser,
  stores,
  categories,
  onSave,
  onCancel,
}: ProductWizardProps) {
  const [mode, setMode] = useState<WizardMode>('quick');
  const [activeIndex, setActiveIndex] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Type
  const [productType, setProductType] = useState<ProductType>('physical');
  const [manageStock, setManageStock] = useState(true);
  const [hasVariants, setHasVariants] = useState(false);

  // General info
  const [name, setName] = useState('');
  const [reference, setReference] = useState('');
  const [brand, setBrand] = useState('');
  const [storeId, setStoreId] = useState(staffUser.storeIds[0] || stores[0]?.id || '');
  const [categoryId, setCategoryId] = useState(categories[0]?.id || '');
  const [shortDescription, setShortDescription] = useState('');
  const [description, setDescription] = useState('');
  const [condition, setCondition] = useState<'NEW' | 'USED' | 'REFURBISHED' | 'DISPLAY' | 'DAMAGED'>('NEW');
  const [isActive] = useState(true);

  // Media
  const [imageUrls, setImageUrls] = useState<string[]>([]);
  const [newImageUrl, setNewImageUrl] = useState('');

  // Attributes
  const [attributes, setAttributes] = useState<Record<string, string>>({});

  // Pricing
  const [price, setPrice] = useState('150000');
  const [costPrice, setCostPrice] = useState('');
  const [wholesalePrice, setWholesalePrice] = useState('');
  const [minPrice, setMinPrice] = useState('');
  const [promoPrice, setPromoPrice] = useState('');
  const [tvaRate, setTvaRate] = useState('20');

  // Variants
  const [variantAxes, setVariantAxes] = useState<string[]>([]);
  const [generatedVariants, setGeneratedVariants] = useState<Partial<ProductVariant>[]>([]);

  // Stock
  const [initialStock, setInitialStock] = useState('0');
  const [alertThreshold, setAlertThreshold] = useState('5');

  // Traceability
  const [traceabilityMode, setTraceabilityMode] = useState<'NONE' | 'SERIAL' | 'IMEI' | 'BATCH'>('NONE');
  const [requiresSerialOrLot, setRequiresSerialOrLot] = useState(false);

  // Supplier
  const [supplierName, setSupplierName] = useState('');
  const [supplierReference, setSupplierReference] = useState('');
  const [leadTimeDays, setLeadTimeDays] = useState('');

  // Warranty
  const [warrantyMonths, setWarrantyMonths] = useState('');
  const [warrantyProvider, setWarrantyProvider] = useState('');

  // Logistics
  const [weight, setWeight] = useState('');
  const [length, setLength] = useState('');
  const [width, setWidth] = useState('');
  const [height, setHeight] = useState('');
  const [fragile, setFragile] = useState(false);
  const [deliveryEnabled, setDeliveryEnabled] = useState(true);
  const [pickupEnabled, setPickupEnabled] = useState(true);

  // Specific params
  const [serviceDuration, setServiceDuration] = useState('');
  const [serviceMode, setServiceMode] = useState<'IN_STORE' | 'ON_SITE' | 'REMOTE' | 'HYBRID'>('IN_STORE');
  const [subscriptionPeriod, setSubscriptionPeriod] = useState<'DAY' | 'WEEK' | 'MONTH' | 'QUARTER' | 'SEMESTER' | 'YEAR'>('MONTH');
  const [subscriptionPrice, setSubscriptionPrice] = useState('');
  const [digitalDeliveryMode, setDigitalDeliveryMode] = useState<'DOWNLOAD' | 'LICENSE_KEY' | 'EMAIL'>('DOWNLOAD');
  const [digitalLicenseKey, setDigitalLicenseKey] = useState('');
  const [digitalMaxDownloads, setDigitalMaxDownloads] = useState('');
  const [rentalUnit, setRentalUnit] = useState('jour');
  const [rentalTariff, setRentalTariff] = useState('');
  const [rentalCaution, setRentalCaution] = useState('');
  const [rentalMinDuration, setRentalMinDuration] = useState('');
  const [rentalMaxDuration] = useState('');

  // Online store / SEO
  const [slug, setSlug] = useState('');
  const [seoTitle, setSeoTitle] = useState('');
  const [seoDescription, setSeoDescription] = useState('');

  // Marketplace
  const [marketplaceVisible, setMarketplaceVisible] = useState(true);
  const [marketplaceOwner, setMarketplaceOwner] = useState<'TECHBOUTIQUE' | 'SELLER'>('TECHBOUTIQUE');

  // Channels
  const [channels, setChannels] = useState<string[]>(['pos', 'web', 'mobile', 'marketplace']);

  const sections = mode === 'quick' ? QUICK_SECTIONS : FULL_SECTIONS;
  const safeIndex = Math.min(activeIndex, sections.length - 1);
  const currentSection = sections[safeIndex];
  const isLastStep = safeIndex === sections.length - 1;

  const selectedCategory = useMemo(
    () => categories.find((c) => c.id === categoryId),
    [categoryId, categories],
  );
  const selectedTypeMeta = useMemo(
    () => PRODUCT_TYPES.find((t) => t.value === productType) ?? PRODUCT_TYPES[0],
    [productType],
  );
  const requiredAttributes = useMemo(
    () => selectedCategory?.attributes?.filter((a) => a.active !== false && a.required) ?? [],
    [selectedCategory],
  );
  const variantAxesFromCategory = useMemo(
    () => selectedCategory?.attributes?.filter((a) => a.active !== false && a.variantAxis) ?? [],
    [selectedCategory],
  );
  const availableStores = useMemo(() => {
    const allowed = stores.filter((s) => staffUser.storeIds.includes(s.id));
    return allowed.length > 0 ? allowed : stores;
  }, [stores, staffUser.storeIds]);

  const canGoNext = useMemo(() => {
    if (currentSection.id === 'type') return Boolean(productType);
    if (currentSection.id === 'essential') {
      const hasBasic = Boolean(name.trim() && reference.trim() && categoryId);
      const hasAttrs = requiredAttributes.every((a) => Boolean(attributes[a.key]?.trim()));
      return hasBasic && hasAttrs;
    }
    if (currentSection.id === 'pricing') return Number(price) > 0;
    return true;
  }, [currentSection.id, productType, name, reference, categoryId, requiredAttributes, attributes, price]);

  const completeness = useMemo(() => {
    const product = {
      type: productType,
      name,
      reference,
      categoryId,
      price: Number(price) || 0,
      sku: reference,
      status: 'draft' as const,
      published: false,
      images: imageUrls,
      attributes,
      channels,
      manageStock,
      costPrice: costPrice ? Number(costPrice) : undefined,
      promoPrice: promoPrice ? Number(promoPrice) : undefined,
      description,
      shortDescription,
      slug,
      seoTitle,
      seoDescription,
      marketplaceVisible,
      marketplaceOwner,
      marketplaceCommissionRate: undefined,
      marketplaceSellerId: undefined,
      condition,
    };
    const category = selectedCategory
      ? {
          id: selectedCategory.id,
          status: selectedCategory.status,
          attributes: selectedCategory.attributes,
        }
      : undefined;
    const variants = generatedVariants.length > 0 ? generatedVariants : undefined;
    return validateProductCompleteness(product as any, category, variants as any);
  }, [
    productType,
    name,
    reference,
    categoryId,
    price,
    imageUrls,
    description,
    shortDescription,
    slug,
    seoTitle,
    seoDescription,
    marketplaceVisible,
    marketplaceOwner,
    condition,
    attributes,
    channels,
    manageStock,
    costPrice,
    promoPrice,
    selectedCategory,
    generatedVariants,
  ]);

  const isSectionCompleted = (section: WizardSection) => {
    if (section.id === 'type') return Boolean(productType);
    if (section.id === 'essential') {
      return (
        Boolean(name.trim() && reference.trim() && categoryId) &&
        requiredAttributes.every((a) => Boolean(attributes[a.key]?.trim()))
      );
    }
    if (section.id === 'pricing') return Number(price) > 0;
    if (section.id === 'summary') return false;
    return section.stepIndexes.some((idx) => completeness.stepsCompleted.includes(idx));
  };

  const currentSectionIssues = useMemo(
    () =>
      completeness.issues.filter(
        (i) =>
          currentSection.id !== 'summary' &&
          i.step !== undefined &&
          currentSection.stepIndexes.includes(i.step),
      ),
    [completeness.issues, currentSection],
  );

  function switchMode(nextMode: WizardMode) {
    if (nextMode === mode) return;
    const prevId = currentSection.id;
    const targetList = nextMode === 'quick' ? QUICK_SECTIONS : FULL_SECTIONS;
    const matchingIdx = targetList.findIndex((s) => s.id === prevId);
    setMode(nextMode);
    setActiveIndex(matchingIdx >= 0 ? matchingIdx : 0);
  }

  function handleTypeChange(newType: ProductType) {
    const typeConfig = PRODUCT_TYPES.find((t) => t.value === newType);
    setProductType(newType);
    if (typeConfig) {
      setManageStock(typeConfig.manageStock);
      setHasVariants(typeConfig.hasVariants);
    }
  }

  function handleAddImageUrl() {
    const cleaned = newImageUrl.trim();
    if (!cleaned) return;
    setImageUrls((prev) => (prev.includes(cleaned) ? prev : [...prev, cleaned]));
    setNewImageUrl('');
  }

  function handleGenerateVariants() {
    const selectedAxes = variantAxesFromCategory.filter((a) => variantAxes.includes(a.key));
    if (selectedAxes.length === 0) return;
    const axes = selectedAxes.map((a) => ({
      key: a.key,
      label: a.label,
      values: a.values,
    }));
    const variants = generateVariantCombinations(axes, reference || 'PROD', Number(price) || 0);
    setGeneratedVariants(
      variants.map((v) => ({
        name: v.name,
        sku: v.sku,
        color: v.color,
        size: v.size,
        storage: v.storage,
        ram: v.ram,
        price: v.price,
        status: 'active',
        attributes: v.attributes,
      })),
    );
  }

  async function handleSave(publish: boolean) {
    setLoading(true);
    setError(null);
    try {
      const productData: Partial<Product> = {
        name: name.trim(),
        reference: reference.trim(),
        brand: brand.trim(),
        storeId,
        categoryId,
        type: productType,
        price: Number(price),
        tvaRate: Number(tvaRate),
        status: publish ? 'active' : 'draft',
        published: publish,
        shortDescription: shortDescription.trim() || undefined,
        description: description.trim() || undefined,
        condition,
        isActive,
        manageStock,
        costPrice: costPrice ? Number(costPrice) : undefined,
        wholesalePrice: wholesalePrice ? Number(wholesalePrice) : undefined,
        minPrice: minPrice ? Number(minPrice) : undefined,
        promoPrice: promoPrice ? Number(promoPrice) : undefined,
        alertThreshold: Number(alertThreshold),
        slug: slug.trim() || undefined,
        seoTitle: seoTitle.trim() || undefined,
        seoDescription: seoDescription.trim() || undefined,
        marketplaceVisible,
        marketplaceOwner,
        channels: channels as Product['channels'],
        attributes,
        images: imageUrls.length > 0 ? imageUrls : undefined,
        traceabilityMode: traceabilityMode !== 'NONE' ? traceabilityMode : undefined,
        requiresSerialOrLot: requiresSerialOrLot || undefined,
        weight: weight ? Number(weight) : undefined,
        length: length ? Number(length) : undefined,
        width: width ? Number(width) : undefined,
        height: height ? Number(height) : undefined,
        fragile: fragile || undefined,
        deliveryEnabled,
        pickupEnabled,
        serviceDuration: serviceDuration ? Number(serviceDuration) : undefined,
        serviceMode: productType === 'service' ? serviceMode : undefined,
        subscriptionPeriod: productType === 'subscription' ? subscriptionPeriod : undefined,
        subscriptionPrice: subscriptionPrice ? Number(subscriptionPrice) : undefined,
        digitalDeliveryMode: productType === 'digital' ? digitalDeliveryMode : undefined,
        digitalLicenseKey: digitalLicenseKey || undefined,
        digitalMaxDownloads: digitalMaxDownloads ? Number(digitalMaxDownloads) : undefined,
        rentalUnit: productType === 'rental' ? rentalUnit : undefined,
        rentalTariff: rentalTariff ? Number(rentalTariff) : undefined,
        rentalCaution: rentalCaution ? Number(rentalCaution) : undefined,
        rentalMinDuration: rentalMinDuration ? Number(rentalMinDuration) : undefined,
        rentalMaxDuration: rentalMaxDuration ? Number(rentalMaxDuration) : undefined,
        warrantyMonths: warrantyMonths ? Number(warrantyMonths) : undefined,
        warrantyProvider: warrantyProvider || undefined,
      };

      const variantsData =
        generatedVariants.length > 0
          ? generatedVariants
          : [{ color: 'Standard', price: Number(price), status: 'active' as const, attributes: {} }];

      await onSave(productData, variantsData, Number(initialStock));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de l’enregistrement.');
    } finally {
      setLoading(false);
    }
  }

  const marginPercent =
    costPrice && Number(price) > 0 && Number(costPrice) > 0
      ? (((Number(price) - Number(costPrice)) / Number(costPrice)) * 100).toFixed(1)
      : null;

  const showPromoStrike = Boolean(promoPrice && Number(promoPrice) > 0 && Number(promoPrice) < Number(price));
  const displayedPrice = showPromoStrike ? promoPrice : price;

  return (
    <div className="w-full overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      {/* Top Header (inspired by clean registration card) */}
      <div className="px-6 pt-6 pb-5 sm:px-8">
        <div className="flex items-start justify-between gap-4">
          <div className="inline-flex rounded-full bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => switchMode('quick')}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all whitespace-nowrap ${
                mode === 'quick'
                  ? 'bg-white text-[#2B4EA2] shadow-sm'
                  : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              Mode rapide
            </button>
            <button
              type="button"
              onClick={() => switchMode('full')}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all whitespace-nowrap ${
                mode === 'full'
                  ? 'bg-white text-[#2B4EA2] shadow-sm'
                  : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              Configuration complète
            </button>
          </div>

          <button
            type="button"
            onClick={onCancel}
            aria-label="Fermer la création produit"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-slate-500 transition-colors hover:bg-slate-100 hover:text-[#0A2540]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <h2 className="mt-4 font-display text-2xl font-bold tracking-tight text-[#0A2540]">
          Créer un nouveau produit
        </h2>

        {/* Clean Step Navigation (4 or 6 steps, cohesive royal blue & emerald checkmarks) */}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {sections.map((sec, idx) => {
            const isCurrent = idx === safeIndex;
            const completed = isSectionCompleted(sec);
            return (
              <button
                key={sec.id}
                type="button"
                onClick={() => setActiveIndex(idx)}
                className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-all whitespace-nowrap ${
                  isCurrent
                    ? 'border-[#2B4EA2] bg-[#2B4EA2] text-white shadow-sm'
                    : completed
                    ? 'border-[#2B4EA2]/25 bg-[#EEF3FC] text-[#2B4EA2] hover:bg-[#E2EAFA]'
                    : 'border-slate-200 bg-white text-slate-500 hover:border-slate-300 hover:text-slate-700'
                }`}
              >
                <span
                  className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[10px] ${
                    isCurrent
                      ? 'bg-white text-[#2B4EA2]'
                      : completed
                      ? 'bg-emerald-500 text-white'
                      : 'border border-slate-300 text-slate-400'
                  }`}
                >
                  {completed ? <Check className="h-2.5 w-2.5 stroke-[3]" /> : idx + 1}
                </span>
                {sec.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Step Content */}
      <div className="border-t border-slate-100 px-6 py-6 sm:px-8">
        <div className="mb-5">
          <h3 className="font-display text-base font-bold text-[#0A2540]">
            {currentSection.title}
          </h3>
          <p className="mt-0.5 text-sm text-slate-500">{currentSection.subtitle}</p>
        </div>

        {/* SECTION: TYPE */}
        {currentSection.id === 'type' && (
          <div className="space-y-5">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {PRODUCT_TYPES.map((pt) => {
                const selected = productType === pt.value;
                return (
                  <button
                    key={pt.value}
                    type="button"
                    onClick={() => handleTypeChange(pt.value)}
                    className={`flex items-start justify-between gap-3 rounded-xl border p-4 text-left transition-all ${
                      selected
                        ? 'border-[#2B4EA2] bg-[#EEF3FC] ring-1 ring-[#2B4EA2]/20'
                        : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/70'
                    }`}
                  >
                    <div className="min-w-0">
                      <span
                        className={`block text-sm font-semibold ${
                          selected ? 'text-[#1E3A8A]' : 'text-[#0A2540]'
                        }`}
                      >
                        {pt.label}
                      </span>
                      <span className="mt-0.5 block text-xs text-slate-500">
                        {pt.description}
                      </span>
                    </div>
                    <span
                      className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors ${
                        selected
                          ? 'border-[#2B4EA2] bg-[#2B4EA2] text-white'
                          : 'border-slate-300 bg-white'
                      }`}
                    >
                      {selected && <Check className="h-3 w-3 stroke-[3]" />}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className={`${sectionDividerCls} flex flex-wrap gap-6`}>
              <label className="flex cursor-pointer items-center gap-2.5 select-none">
                <input
                  type="checkbox"
                  checked={manageStock}
                  onChange={(e) => setManageStock(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-[#2B4EA2] focus:ring-[#2B4EA2]"
                />
                <span className="text-sm font-medium text-slate-700">
                  Gérer le stock de cet article
                </span>
              </label>
              <label className="flex cursor-pointer items-center gap-2.5 select-none">
                <input
                  type="checkbox"
                  checked={hasVariants}
                  onChange={(e) => setHasVariants(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-[#2B4EA2] focus:ring-[#2B4EA2]"
                />
                <span className="text-sm font-medium text-slate-700">
                  Ce produit possède des variantes
                </span>
              </label>
            </div>
          </div>
        )}

        {/* SECTION: ESSENTIAL (Infos + Médias + Attributs requis) */}
        {currentSection.id === 'essential' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className={labelCls}>Nom du produit *</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ex : Ordinateur portable Pro 16 pouces"
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Référence interne *</label>
                <input
                  type="text"
                  value={reference}
                  onChange={(e) => setReference(e.target.value)}
                  placeholder="Ex : PROD-0001"
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Marque</label>
                <input
                  type="text"
                  value={brand}
                  onChange={(e) => setBrand(e.target.value)}
                  placeholder="Ex : Lenovo, Apple, Samsung…"
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Boutique *</label>
                <select
                  value={storeId}
                  onChange={(e) => setStoreId(e.target.value)}
                  className={inputCls}
                >
                  {availableStores.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelCls}>Catégorie *</label>
                <select
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className={inputCls}
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelCls}>État du produit</label>
                <select
                  value={condition}
                  onChange={(e) => setCondition(e.target.value as typeof condition)}
                  className={inputCls}
                >
                  <option value="NEW">Neuf</option>
                  <option value="USED">Occasion</option>
                  <option value="REFURBISHED">Reconditionné</option>
                  <option value="DISPLAY">Article d’exposition</option>
                  <option value="DAMAGED">Endommagé</option>
                </select>
              </div>
              <div>
                <label className={labelCls}>Description courte</label>
                <input
                  type="text"
                  value={shortDescription}
                  onChange={(e) => setShortDescription(e.target.value)}
                  placeholder="Résumé en une ligne pour les listes"
                  className={inputCls}
                />
              </div>
              <div className="sm:col-span-2">
                <label className={labelCls}>Description détaillée</label>
                <textarea
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Points forts, contenu de la boîte, usages recommandés…"
                  rows={3}
                  className={`${inputCls} resize-none`}
                />
              </div>
            </div>

            {/* Médias */}
            <div className={sectionDividerCls}>
              <h4 className="mb-3 text-sm font-semibold text-[#0A2540]">Photos du produit</h4>
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  type="url"
                  value={newImageUrl}
                  onChange={(e) => setNewImageUrl(e.target.value)}
                  placeholder="https://exemple.com/photo-produit.jpg"
                  className={`${inputCls} flex-1`}
                />
                <button
                  type="button"
                  onClick={handleAddImageUrl}
                  disabled={!newImageUrl.trim()}
                  className="rounded-xl bg-[#2B4EA2] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#1E3A8A] disabled:opacity-40 whitespace-nowrap"
                >
                  Ajouter la photo
                </button>
              </div>
              {imageUrls.length > 0 ? (
                <div className="mt-3 grid grid-cols-3 gap-3 sm:grid-cols-5">
                  {imageUrls.map((url, i) => (
                    <div key={`${url}-${i}`} className="group relative overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
                      <img
                        src={url}
                        alt={`Visuel ${i + 1}`}
                        referrerPolicy="no-referrer"
                        className="h-20 w-full object-cover"
                        onError={(e) => {
                          (e.target as HTMLImageElement).style.display = 'none';
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => setImageUrls((prev) => prev.filter((_, idx) => idx !== i))}
                        aria-label={`Retirer la photo ${i + 1}`}
                        className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-slate-900/75 text-white opacity-90 transition-opacity hover:bg-red-600"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                      {i === 0 && (
                        <span className="absolute bottom-1.5 left-1.5 rounded bg-[#2B4EA2] px-1.5 py-0.5 text-[10px] font-semibold text-white">
                          Principale
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="mt-2 text-xs text-slate-400">
                  Optionnel : ajoutez des URLs d’images. La première servira de photo principale.
                </p>
              )}
            </div>

            {/* Attributs requis de la catégorie */}
            {requiredAttributes.length > 0 && (
              <div className={sectionDividerCls}>
                <h4 className="mb-3 text-sm font-semibold text-[#0A2540]">
                  Caractéristiques requises ({selectedCategory?.name})
                </h4>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {requiredAttributes.map((attr) => (
                    <div key={attr.key}>
                      <label className={labelCls}>
                        {attr.label}
                        {attr.unit ? ` (${attr.unit})` : ''} *
                      </label>
                      {attr.fieldType === 'select' || (attr.values && attr.values.length > 0) ? (
                        <select
                          value={attributes[attr.key] || ''}
                          onChange={(e) =>
                            setAttributes((prev) => ({ ...prev, [attr.key]: e.target.value }))
                          }
                          className={inputCls}
                        >
                          <option value="">Sélectionner…</option>
                          {attr.values?.map((v) => (
                            <option key={v} value={v}>
                              {v}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          type={attr.fieldType === 'number' ? 'number' : 'text'}
                          value={attributes[attr.key] || ''}
                          onChange={(e) =>
                            setAttributes((prev) => ({ ...prev, [attr.key]: e.target.value }))
                          }
                          placeholder={attr.placeholder || (attr.unit ? `En ${attr.unit}` : '')}
                          className={inputCls}
                        />
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* SECTION: PRICING (Prix + Variantes + Stock en mode rapide) */}
        {currentSection.id === 'pricing' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className={labelCls}>Prix de vente (Ar) *</label>
                <input
                  type="number"
                  min="0"
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  className={`${inputCls} tabular-nums font-semibold`}
                />
              </div>
              <div>
                <label className={labelCls}>TVA (%)</label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  value={tvaRate}
                  onChange={(e) => setTvaRate(e.target.value)}
                  className={`${inputCls} tabular-nums`}
                />
              </div>
              <div>
                <label className={labelCls}>Prix promotionnel (Ar)</label>
                <input
                  type="number"
                  min="0"
                  value={promoPrice}
                  onChange={(e) => setPromoPrice(e.target.value)}
                  placeholder="Optionnel"
                  className={`${inputCls} tabular-nums`}
                />
              </div>
              <div>
                <label className={labelCls}>Prix d’achat (Ar)</label>
                <input
                  type="number"
                  min="0"
                  value={costPrice}
                  onChange={(e) => setCostPrice(e.target.value)}
                  placeholder="Optionnel (calcul de marge)"
                  className={`${inputCls} tabular-nums`}
                />
              </div>
              {mode === 'full' && (
                <>
                  <div>
                    <label className={labelCls}>Prix de gros (Ar)</label>
                    <input
                      type="number"
                      min="0"
                      value={wholesalePrice}
                      onChange={(e) => setWholesalePrice(e.target.value)}
                      placeholder="Optionnel"
                      className={`${inputCls} tabular-nums`}
                    />
                  </div>
                  <div>
                    <label className={labelCls}>Prix plancher minimum (Ar)</label>
                    <input
                      type="number"
                      min="0"
                      value={minPrice}
                      onChange={(e) => setMinPrice(e.target.value)}
                      placeholder="Optionnel"
                      className={`${inputCls} tabular-nums`}
                    />
                  </div>
                </>
              )}
            </div>

            {marginPercent !== null && (
              <div className="flex items-center justify-between rounded-xl bg-[#EEF3FC] px-4 py-3 text-sm">
                <span className="font-medium text-slate-700">Marge brute estimée</span>
                <span
                  className={`font-bold tabular-nums ${
                    Number(price) > Number(costPrice) ? 'text-emerald-700' : 'text-red-600'
                  }`}
                >
                  {marginPercent}%
                </span>
              </div>
            )}

            {/* Quick mode includes stock right here */}
            {mode === 'quick' && manageStock && (
              <div className={sectionDividerCls}>
                <h4 className="mb-3 text-sm font-semibold text-[#0A2540]">Stock initial</h4>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className={labelCls}>Quantité en stock</label>
                    <input
                      type="number"
                      min="0"
                      value={initialStock}
                      onChange={(e) => setInitialStock(e.target.value)}
                      className={`${inputCls} tabular-nums`}
                    />
                  </div>
                  <div>
                    <label className={labelCls}>Seuil d’alerte stock faible</label>
                    <input
                      type="number"
                      min="0"
                      value={alertThreshold}
                      onChange={(e) => setAlertThreshold(e.target.value)}
                      className={`${inputCls} tabular-nums`}
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Variants */}
            {hasVariants && (
              <div className={sectionDividerCls}>
                <h4 className="mb-2 text-sm font-semibold text-[#0A2540]">Déclinaisons et variantes</h4>
                {variantAxesFromCategory.length > 0 ? (
                  <div className="space-y-4">
                    <div className="flex flex-wrap gap-2">
                      {variantAxesFromCategory.map((attr) => {
                        const checked = variantAxes.includes(attr.key);
                        return (
                          <label
                            key={attr.key}
                            className={`flex cursor-pointer items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors select-none ${
                              checked
                                ? 'border-[#2B4EA2] bg-[#EEF3FC] text-[#2B4EA2]'
                                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) =>
                                setVariantAxes((prev) =>
                                  e.target.checked
                                    ? [...prev, attr.key]
                                    : prev.filter((k) => k !== attr.key),
                                )
                              }
                              className="h-3.5 w-3.5 rounded border-slate-300 text-[#2B4EA2]"
                            />
                            {attr.label}
                          </label>
                        );
                      })}
                    </div>
                    <button
                      type="button"
                      onClick={handleGenerateVariants}
                      disabled={variantAxes.length === 0}
                      className="rounded-xl bg-[#2B4EA2] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1E3A8A] disabled:opacity-40"
                    >
                      Générer les combinaisons
                    </button>
                    {generatedVariants.length > 0 && (
                      <div className="overflow-x-auto rounded-xl border border-slate-200">
                        <table className="w-full text-left text-xs">
                          <thead className="border-b border-slate-200 bg-[#F8FAFC] text-slate-600">
                            <tr>
                              <th className="px-3.5 py-2.5 font-semibold">Nom</th>
                              <th className="px-3.5 py-2.5 font-semibold">SKU</th>
                              <th className="px-3.5 py-2.5 font-semibold">Couleur</th>
                              <th className="px-3.5 py-2.5 font-semibold">Taille</th>
                              <th className="px-3.5 py-2.5 text-right font-semibold">Prix</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {generatedVariants.map((v, i) => (
                              <tr key={`${v.sku}-${i}`}>
                                <td className="px-3.5 py-2.5 font-medium text-[#0A2540]">{v.name}</td>
                                <td className="px-3.5 py-2.5 font-mono text-[11px] text-slate-500">{v.sku}</td>
                                <td className="px-3.5 py-2.5 text-slate-600">{v.color || '—'}</td>
                                <td className="px-3.5 py-2.5 text-slate-600">{v.size || '—'}</td>
                                <td className="px-3.5 py-2.5 text-right font-semibold tabular-nums text-[#0A2540]">
                                  {formatPriceAr(String(v.price ?? 0))}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="rounded-xl bg-[#F8FAFC] px-4 py-3 text-xs text-slate-500">
                    Aucun axe de variante configuré pour cette catégorie. Définissez des attributs marqués « Axe de variante » dans la section Attributs.
                  </p>
                )}
              </div>
            )}
          </div>
        )}

        {/* SECTION: OPERATIONS (Stock, Traçabilité, Fournisseur, Garantie, Logistique, Spécifique) */}
        {currentSection.id === 'operations' && (
          <div className="space-y-6">
            {/* Stock */}
            <div>
              <h4 className="mb-3 text-sm font-semibold text-[#0A2540]">Inventaire</h4>
              {manageStock ? (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className={labelCls}>Stock initial</label>
                    <input
                      type="number"
                      min="0"
                      value={initialStock}
                      onChange={(e) => setInitialStock(e.target.value)}
                      className={`${inputCls} tabular-nums`}
                    />
                  </div>
                  <div>
                    <label className={labelCls}>Seuil d’alerte</label>
                    <input
                      type="number"
                      min="0"
                      value={alertThreshold}
                      onChange={(e) => setAlertThreshold(e.target.value)}
                      className={`${inputCls} tabular-nums`}
                    />
                  </div>
                </div>
              ) : (
                <p className="rounded-xl bg-[#F8FAFC] px-4 py-3 text-xs text-slate-500">
                  La gestion du stock est désactivée pour ce type de produit.
                </p>
              )}
            </div>

            {/* Traceability */}
            <div className={sectionDividerCls}>
              <h4 className="mb-3 text-sm font-semibold text-[#0A2540]">Traçabilité (séries & lots)</h4>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {[
                  { value: 'NONE', label: 'Aucune' },
                  { value: 'SERIAL', label: 'Numéro de série' },
                  { value: 'IMEI', label: 'IMEI' },
                  { value: 'BATCH', label: 'Lot / Batch' },
                ].map((m) => (
                  <button
                    key={m.value}
                    type="button"
                    onClick={() => setTraceabilityMode(m.value as typeof traceabilityMode)}
                    className={`rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                      traceabilityMode === m.value
                        ? 'border-[#2B4EA2] bg-[#EEF3FC] text-[#2B4EA2]'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
              <label className="mt-3 flex cursor-pointer items-center gap-2.5 select-none">
                <input
                  type="checkbox"
                  checked={requiresSerialOrLot}
                  onChange={(e) => setRequiresSerialOrLot(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-[#2B4EA2]"
                />
                <span className="text-sm text-slate-700">
                  Exiger un numéro de série ou de lot à la vente
                </span>
              </label>
            </div>

            {/* Supplier & Warranty */}
            <div className={`${sectionDividerCls} grid grid-cols-1 gap-4 sm:grid-cols-2`}>
              <div className="sm:col-span-2">
                <h4 className="text-sm font-semibold text-[#0A2540]">Fournisseur & garantie</h4>
              </div>
              <div>
                <label className={labelCls}>Fournisseur principal</label>
                <input
                  type="text"
                  value={supplierName}
                  onChange={(e) => setSupplierName(e.target.value)}
                  placeholder="Nom du fournisseur"
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Référence fournisseur</label>
                <input
                  type="text"
                  value={supplierReference}
                  onChange={(e) => setSupplierReference(e.target.value)}
                  placeholder="Référence externe"
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Délai d’approvisionnement (jours)</label>
                <input
                  type="number"
                  min="0"
                  value={leadTimeDays}
                  onChange={(e) => setLeadTimeDays(e.target.value)}
                  placeholder="Ex : 7"
                  className={`${inputCls} tabular-nums`}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={labelCls}>Garantie (mois)</label>
                  <input
                    type="number"
                    min="0"
                    value={warrantyMonths}
                    onChange={(e) => setWarrantyMonths(e.target.value)}
                    placeholder="12"
                    className={`${inputCls} tabular-nums`}
                  />
                </div>
                <div>
                  <label className={labelCls}>Prise en charge</label>
                  <select
                    value={warrantyProvider}
                    onChange={(e) => setWarrantyProvider(e.target.value)}
                    className={inputCls}
                  >
                    <option value="">—</option>
                    <option value="constructeur">Constructeur</option>
                    <option value="fournisseur">Fournisseur</option>
                    <option value="techboutique">Boutique</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Logistics */}
            <div className={sectionDividerCls}>
              <h4 className="mb-3 text-sm font-semibold text-[#0A2540]">Logistique & expédition</h4>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className={labelCls}>Poids (kg)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={weight}
                    onChange={(e) => setWeight(e.target.value)}
                    placeholder="Ex : 1.5"
                    className={`${inputCls} tabular-nums`}
                  />
                </div>
                <div>
                  <label className={labelCls}>Dimensions colis (L × l × H en cm)</label>
                  <div className="grid grid-cols-3 gap-2">
                    <input type="number" min="0" value={length} onChange={(e) => setLength(e.target.value)} placeholder="L" className={`${inputCls} tabular-nums`} />
                    <input type="number" min="0" value={width} onChange={(e) => setWidth(e.target.value)} placeholder="l" className={`${inputCls} tabular-nums`} />
                    <input type="number" min="0" value={height} onChange={(e) => setHeight(e.target.value)} placeholder="H" className={`${inputCls} tabular-nums`} />
                  </div>
                </div>
              </div>
              <div className="mt-4 flex flex-wrap gap-6">
                <label className="flex cursor-pointer items-center gap-2 select-none">
                  <input type="checkbox" checked={fragile} onChange={(e) => setFragile(e.target.checked)} className="h-4 w-4 rounded border-slate-300 text-[#2B4EA2]" />
                  <span className="text-sm text-slate-700">Article fragile</span>
                </label>
                <label className="flex cursor-pointer items-center gap-2 select-none">
                  <input type="checkbox" checked={deliveryEnabled} onChange={(e) => setDeliveryEnabled(e.target.checked)} className="h-4 w-4 rounded border-slate-300 text-[#2B4EA2]" />
                  <span className="text-sm text-slate-700">Livraison autorisée</span>
                </label>
                <label className="flex cursor-pointer items-center gap-2 select-none">
                  <input type="checkbox" checked={pickupEnabled} onChange={(e) => setPickupEnabled(e.target.checked)} className="h-4 w-4 rounded border-slate-300 text-[#2B4EA2]" />
                  <span className="text-sm text-slate-700">Retrait boutique</span>
                </label>
              </div>
            </div>

            {/* Type-specific params */}
            {['service', 'subscription', 'digital', 'rental'].includes(productType) && (
              <div className={sectionDividerCls}>
                <h4 className="mb-3 text-sm font-semibold text-[#0A2540]">
                  Paramètres spécifiques ({selectedTypeMeta.label})
                </h4>
                {productType === 'service' && (
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label className={labelCls}>Durée (minutes)</label>
                      <input type="number" min="0" value={serviceDuration} onChange={(e) => setServiceDuration(e.target.value)} placeholder="60" className={inputCls} />
                    </div>
                    <div>
                      <label className={labelCls}>Mode de prestation</label>
                      <select value={serviceMode} onChange={(e) => setServiceMode(e.target.value as typeof serviceMode)} className={inputCls}>
                        <option value="IN_STORE">En boutique</option>
                        <option value="ON_SITE">Chez le client</option>
                        <option value="REMOTE">À distance</option>
                        <option value="HYBRID">Hybride</option>
                      </select>
                    </div>
                  </div>
                )}
                {productType === 'subscription' && (
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label className={labelCls}>Périodicité</label>
                      <select value={subscriptionPeriod} onChange={(e) => setSubscriptionPeriod(e.target.value as typeof subscriptionPeriod)} className={inputCls}>
                        <option value="DAY">Journalier</option>
                        <option value="WEEK">Hebdomadaire</option>
                        <option value="MONTH">Mensuel</option>
                        <option value="QUARTER">Trimestriel</option>
                        <option value="SEMESTER">Semestriel</option>
                        <option value="YEAR">Annuel</option>
                      </select>
                    </div>
                    <div>
                      <label className={labelCls}>Prix récurrent (Ar)</label>
                      <input type="number" min="0" value={subscriptionPrice} onChange={(e) => setSubscriptionPrice(e.target.value)} placeholder="50000" className={inputCls} />
                    </div>
                  </div>
                )}
                {productType === 'digital' && (
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label className={labelCls}>Mode de livraison</label>
                      <select value={digitalDeliveryMode} onChange={(e) => setDigitalDeliveryMode(e.target.value as typeof digitalDeliveryMode)} className={inputCls}>
                        <option value="DOWNLOAD">Téléchargement</option>
                        <option value="LICENSE_KEY">Clé de licence</option>
                        <option value="EMAIL">Email</option>
                      </select>
                    </div>
                    <div>
                      <label className={labelCls}>Téléchargements max</label>
                      <input type="number" min="0" value={digitalMaxDownloads} onChange={(e) => setDigitalMaxDownloads(e.target.value)} placeholder="3" className={inputCls} />
                    </div>
                    {digitalDeliveryMode === 'LICENSE_KEY' && (
                      <div className="sm:col-span-2">
                        <label className={labelCls}>Clé de licence</label>
                        <input type="text" value={digitalLicenseKey} onChange={(e) => setDigitalLicenseKey(e.target.value)} placeholder="Clé ou modèle de licence" className={inputCls} />
                      </div>
                    )}
                  </div>
                )}
                {productType === 'rental' && (
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label className={labelCls}>Unité de facturation</label>
                      <input type="text" value={rentalUnit} onChange={(e) => setRentalUnit(e.target.value)} placeholder="jour, heure, semaine…" className={inputCls} />
                    </div>
                    <div>
                      <label className={labelCls}>Tarif (Ar)</label>
                      <input type="number" min="0" value={rentalTariff} onChange={(e) => setRentalTariff(e.target.value)} placeholder="10000" className={inputCls} />
                    </div>
                    <div>
                      <label className={labelCls}>Caution (Ar)</label>
                      <input type="number" min="0" value={rentalCaution} onChange={(e) => setRentalCaution(e.target.value)} placeholder="50000" className={inputCls} />
                    </div>
                    <div>
                      <label className={labelCls}>Durée minimale</label>
                      <input type="number" min="0" value={rentalMinDuration} onChange={(e) => setRentalMinDuration(e.target.value)} placeholder="1" className={inputCls} />
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* SECTION: CHANNELS (SEO + Marketplace + Canaux) */}
        {currentSection.id === 'channels' && (
          <div className="space-y-6">
            <div>
              <h4 className="mb-3 text-sm font-semibold text-[#0A2540]">Canaux de vente actifs</h4>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {[
                  { value: 'pos', label: 'POS (Caisse)' },
                  { value: 'web', label: 'Site web' },
                  { value: 'mobile', label: 'App Android' },
                  { value: 'marketplace', label: 'Marketplace' },
                ].map((ch) => {
                  const selected = channels.includes(ch.value);
                  return (
                    <button
                      key={ch.value}
                      type="button"
                      onClick={() =>
                        setChannels((prev) =>
                          selected ? prev.filter((c) => c !== ch.value) : [...prev, ch.value],
                        )
                      }
                      className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-semibold transition-colors ${
                        selected
                          ? 'border-[#2B4EA2] bg-[#EEF3FC] text-[#2B4EA2]'
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      <span>{ch.label}</span>
                      {selected && <Check className="h-3.5 w-3.5" />}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className={sectionDividerCls}>
              <h4 className="mb-3 text-sm font-semibold text-[#0A2540]">Marketplace</h4>
              <label className="flex cursor-pointer items-center gap-2.5 select-none">
                <input
                  type="checkbox"
                  checked={marketplaceVisible}
                  onChange={(e) => setMarketplaceVisible(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-[#2B4EA2]"
                />
                <span className="text-sm text-slate-700">Afficher sur la marketplace publique</span>
              </label>
              {marketplaceVisible && (
                <div className="mt-3 max-w-sm">
                  <label className={labelCls}>Exploitant</label>
                  <select
                    value={marketplaceOwner}
                    onChange={(e) => setMarketplaceOwner(e.target.value as typeof marketplaceOwner)}
                    className={inputCls}
                  >
                    <option value="TECHBOUTIQUE">Boutique officielle</option>
                    <option value="SELLER">Vendeur tiers</option>
                  </select>
                </div>
              )}
            </div>

            <div className={sectionDividerCls}>
              <h4 className="mb-3 text-sm font-semibold text-[#0A2540]">Référencement (SEO)</h4>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className={labelCls}>Slug URL</label>
                  <input
                    type="text"
                    value={slug}
                    onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-'))}
                    placeholder="ordinateur-portable-pro-16"
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>Méta-titre (max 60 car.)</label>
                  <input
                    type="text"
                    maxLength={60}
                    value={seoTitle}
                    onChange={(e) => setSeoTitle(e.target.value)}
                    placeholder="Titre pour les moteurs de recherche"
                    className={inputCls}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className={labelCls}>Méta-description (max 160 car.)</label>
                  <textarea
                    rows={2}
                    maxLength={160}
                    value={seoDescription}
                    onChange={(e) => setSeoDescription(e.target.value)}
                    placeholder="Courte description affichée dans les résultats de recherche"
                    className={`${inputCls} resize-none`}
                  />
                </div>
              </div>
            </div>
          </div>
        )}

        {/* SECTION: SUMMARY */}
        {currentSection.id === 'summary' && (
          <div className="space-y-5">
            <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-[#F8FAFC]">
              {[
                { label: 'Nom du produit', value: name || '—' },
                { label: 'Type', value: selectedTypeMeta.label },
                { label: 'Référence', value: reference || '—' },
                { label: 'Catégorie', value: selectedCategory?.name || '—' },
                { label: 'Prix de vente', value: formatPriceAr(price) },
                {
                  label: 'Stock initial',
                  value: manageStock ? `${initialStock} unité(s)` : 'Stock non géré',
                },
                {
                  label: 'Canaux',
                  value: channels.length > 0 ? channels.join(', ').toUpperCase() : '—',
                },
              ].map((row) => (
                <div key={row.label} className="flex items-center justify-between gap-4 px-4 py-3 text-sm">
                  <span className="text-slate-500">{row.label}</span>
                  <span className="font-semibold text-[#0A2540] text-right tabular-nums">
                    {row.value}
                  </span>
                </div>
              ))}
              {generatedVariants.length > 0 && (
                <div className="flex items-center justify-between gap-4 px-4 py-3 text-sm">
                  <span className="text-slate-500">Variantes générées</span>
                  <span className="font-semibold text-[#0A2540] tabular-nums">
                    {generatedVariants.length}
                  </span>
                </div>
              )}
            </div>

            {completeness.issues.length > 0 && (
              <div className="space-y-2">
                {completeness.issues.slice(0, 5).map((issue, i) => (
                  <div
                    key={`${issue.step}-${i}`}
                    className={`flex items-start gap-2.5 rounded-xl px-3.5 py-2.5 text-xs ${
                      issue.level === 'error'
                        ? 'bg-red-50 text-red-700'
                        : issue.level === 'warning'
                        ? 'bg-amber-50 text-amber-800'
                        : 'bg-[#EEF3FC] text-[#2B4EA2]'
                    }`}
                  >
                    {issue.level === 'error' ? (
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    ) : issue.level === 'warning' ? (
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    ) : (
                      <Info className="mt-0.5 h-4 w-4 shrink-0" />
                    )}
                    <span>{issue.message}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Inline alerts for current step */}
        {currentSectionIssues.length > 0 && (
          <div className="mt-5 space-y-2">
            {currentSectionIssues.slice(0, 3).map((issue, i) => (
              <div
                key={`${issue.step}-${i}`}
                className={`flex items-start gap-2.5 rounded-xl px-3.5 py-2.5 text-xs ${
                  issue.level === 'error'
                    ? 'bg-red-50 text-red-700'
                    : issue.level === 'warning'
                    ? 'bg-amber-50 text-amber-800'
                    : 'bg-[#EEF3FC] text-[#2B4EA2]'
                }`}
              >
                {issue.level === 'error' ? (
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                ) : issue.level === 'warning' ? (
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                ) : (
                  <Info className="mt-0.5 h-4 w-4 shrink-0" />
                )}
                <span>{issue.message}</span>
              </div>
            ))}
          </div>
        )}

        {error && (
          <div className="mt-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700">
            {error}
          </div>
        )}
      </div>

      {/* Soft-blue Footer Bar (matching reference mockup: live price summary + clear CTA) */}
      <div className="flex flex-col gap-4 border-t border-[#DBE5F7] bg-[#EEF3FC] px-6 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-8">
        <div className="space-y-0.5">
          <div className="flex flex-wrap items-baseline gap-2">
            <span className="text-sm font-medium text-slate-600">Prix :</span>
            {showPromoStrike && (
              <span className="text-sm text-slate-400 line-through tabular-nums">
                {formatPriceAr(price)}
              </span>
            )}
            <span className="font-display text-xl font-bold text-[#0A2540] tabular-nums">
              {formatPriceAr(displayedPrice)}
            </span>
          </div>
          <p className="text-xs text-slate-600">
            {selectedTypeMeta.label}
            {selectedCategory ? ` · ${selectedCategory.name}` : ''}
            {generatedVariants.length > 0 ? ` · ${generatedVariants.length} variante(s)` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2">
          {safeIndex > 0 && (
            <button
              type="button"
              onClick={() => setActiveIndex((i) => Math.max(0, i - 1))}
              className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Précédent
            </button>
          )}

          <button
            type="button"
            onClick={() => handleSave(false)}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#2B4EA2]/25 bg-white px-4 py-2.5 text-xs font-semibold text-[#2B4EA2] transition-colors hover:bg-[#E4ECFA] disabled:opacity-40"
          >
            <Save className="h-3.5 w-3.5" />
            Brouillon
          </button>

          {isLastStep ? (
            <button
              type="button"
              onClick={() => handleSave(true)}
              disabled={loading || !completeness.canPublish}
              className="inline-flex items-center gap-2 rounded-full bg-[#2B4EA2] px-6 py-2.5 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-[#1E3A8A] disabled:cursor-not-allowed disabled:bg-slate-300"
            >
              {loading ? (
                'Publication…'
              ) : (
                <>
                  Publier le produit
                  <Send className="h-3.5 w-3.5" />
                </>
              )}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setActiveIndex((i) => Math.min(sections.length - 1, i + 1))}
              disabled={!canGoNext}
              className="inline-flex items-center gap-2 rounded-full bg-[#2B4EA2] px-6 py-2.5 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-[#1E3A8A] disabled:cursor-not-allowed disabled:bg-slate-300"
            >
              Continuer
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}