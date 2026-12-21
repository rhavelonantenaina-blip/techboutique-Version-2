import React, { useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  Save,
  Package,
  Image,
  Layers,
  DollarSign,
  GitBranch,
  Boxes,
  Barcode,
  Truck,
  ShieldCheck,
  Globe,
  ShoppingBag,
  LayoutGrid,
  AlertTriangle,
  AlertCircle,
  Info,
  Plus,
  Minus,
} from 'lucide-react';
import type {
  Category,
  Product,
  ProductVariant,
  Store,
  PublicStaffUser,
  ProductType,
} from '../../../shared/types.ts';
import { validateProductCompleteness, generateVariantCombinations, type CompletenessIssue } from '../../../shared/rules.ts';
import { apiRequest } from '../lib/api.ts';

const STEPS = [
  { id: 0, label: 'Type', icon: Circle, short: 'Type' },
  { id: 1, label: 'Informations', icon: Package, short: 'Info' },
  { id: 2, label: 'Médias', icon: Image, short: 'Médias' },
  { id: 3, label: 'Attributs', icon: Layers, short: 'Attr.' },
  { id: 4, label: 'Prix', icon: DollarSign, short: 'Prix' },
  { id: 5, label: 'Variantes', icon: GitBranch, short: 'Var.' },
  { id: 6, label: 'Stock', icon: Boxes, short: 'Stock' },
  { id: 7, label: 'Traçabilité', icon: Barcode, short: 'Traç.' },
  { id: 8, label: 'Fournisseur', icon: Truck, short: 'Fourn.' },
  { id: 9, label: 'Garantie', icon: ShieldCheck, short: 'Gar.' },
  { id: 10, label: 'Logistique', icon: Truck, short: 'Log.' },
  { id: 11, label: 'Spécifique', icon: LayoutGrid, short: 'Spéc.' },
  { id: 12, label: 'Boutique', icon: Globe, short: 'Bout.' },
  { id: 13, label: 'Marketplace', icon: ShoppingBag, short: 'Mkt.' },
  { id: 14, label: 'Canaux', icon: LayoutGrid, short: 'Canaux' },
  { id: 15, label: 'Résumé', icon: CheckCircle2, short: 'Résumé' },
];

const PRODUCT_TYPES: { value: ProductType; label: string; description: string; manageStock: boolean; hasVariants: boolean }[] = [
  { value: 'physical', label: 'Produit physique', description: 'Article physique avec stock', manageStock: true, hasVariants: false },
  { value: 'variant', label: 'Produit avec variantes', description: 'Article décliné en plusieurs variantes', manageStock: true, hasVariants: true },
  { value: 'service', label: 'Service', description: 'Prestation de service', manageStock: false, hasVariants: false },
  { value: 'subscription', label: 'Abonnement', description: 'Souscription récurrente', manageStock: false, hasVariants: false },
  { value: 'digital', label: 'Produit numérique', description: 'Téléchargement / licence', manageStock: false, hasVariants: false },
  { value: 'bundle', label: 'Pack / Bundle', description: 'Ensemble de produits groupés', manageStock: true, hasVariants: false },
  { value: 'on_demand', label: 'Produit sur commande', description: 'Produit commandé au fournisseur', manageStock: false, hasVariants: false },
  { value: 'rental', label: 'Produit louable', description: 'Location avec caution', manageStock: true, hasVariants: false },
];

interface ProductWizardProps {
  staffUser: PublicStaffUser;
  stores: Store[];
  categories: Category[];
  onSave: (product: Partial<Product>, variants: Partial<ProductVariant>[], initialStock: number) => Promise<void>;
  onCancel: () => void;
}

export function ProductWizard({ staffUser, stores, categories, onSave, onCancel }: ProductWizardProps) {
  const [step, setStep] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Step 0: Type
  const [productType, setProductType] = useState<ProductType>('physical');
  const [manageStock, setManageStock] = useState(true);
  const [hasVariants, setHasVariants] = useState(false);

  // Step 1: General info
  const [name, setName] = useState('');
  const [reference, setReference] = useState('');
  const [brand, setBrand] = useState('');
  const [storeId, setStoreId] = useState(staffUser.storeIds[0] || '');
  const [categoryId, setCategoryId] = useState(categories[0]?.id || '');
  const [shortDescription, setShortDescription] = useState('');
  const [description, setDescription] = useState('');
  const [condition, setCondition] = useState<'NEW' | 'USED' | 'REFURBISHED' | 'DISPLAY' | 'DAMAGED'>('NEW');
  const [isActive, setIsActive] = useState(true);

  // Step 3: Attributes
  const [attributes, setAttributes] = useState<Record<string, string>>({});

  // Step 4: Pricing
  const [price, setPrice] = useState('150000');
  const [costPrice, setCostPrice] = useState('');
  const [wholesalePrice, setWholesalePrice] = useState('');
  const [minPrice, setMinPrice] = useState('');
  const [promoPrice, setPromoPrice] = useState('');
  const [tvaRate, setTvaRate] = useState('20');

  // Step 5: Variants
  const [variantAxes, setVariantAxes] = useState<string[]>([]);
  const [generatedVariants, setGeneratedVariants] = useState<Partial<ProductVariant>[]>([]);

  // Step 6: Stock
  const [initialStock, setInitialStock] = useState('0');
  const [alertThreshold, setAlertThreshold] = useState('5');

  // Step 7: Traceability
  const [traceabilityMode, setTraceabilityMode] = useState<'NONE' | 'SERIAL' | 'IMEI' | 'BATCH'>('NONE');
  const [requiresSerialOrLot, setRequiresSerialOrLot] = useState(false);

  // Step 8: Supplier
  const [supplierName, setSupplierName] = useState('');
  const [supplierReference, setSupplierReference] = useState('');
  const [leadTimeDays, setLeadTimeDays] = useState('');

  // Step 9: Warranty
  const [warrantyMonths, setWarrantyMonths] = useState('');
  const [warrantyProvider, setWarrantyProvider] = useState('');

  // Step 10: Logistics
  const [weight, setWeight] = useState('');
  const [length, setLength] = useState('');
  const [width, setWidth] = useState('');
  const [height, setHeight] = useState('');
  const [fragile, setFragile] = useState(false);
  const [deliveryEnabled, setDeliveryEnabled] = useState(true);
  const [pickupEnabled, setPickupEnabled] = useState(true);

  // Step 11: Specific params
  const [serviceDuration, setServiceDuration] = useState('');
  const [serviceMode, setServiceMode] = useState<'IN_STORE' | 'ON_SITE' | 'REMOTE' | 'HYBRID'>('IN_STORE');
  const [subscriptionPeriod, setSubscriptionPeriod] = useState<'DAY' | 'WEEK' | 'MONTH' | 'QUARTER' | 'SEMESTER' | 'YEAR'>('MONTH');
  const [subscriptionPrice, setSubscriptionPrice] = useState('');
  const [digitalDeliveryMode, setDigitalDeliveryMode] = useState<'DOWNLOAD' | 'LICENSE_KEY' | 'EMAIL'>('DOWNLOAD');
  const [digitalLicenseKey, setDigitalLicenseKey] = useState('');
  const [digitalMaxDownloads, setDigitalMaxDownloads] = useState('');
  const [rentalUnit, setRentalUnit] = useState('day');
  const [rentalTariff, setRentalTariff] = useState('');
  const [rentalCaution, setRentalCaution] = useState('');
  const [rentalMinDuration, setRentalMinDuration] = useState('');
  const [rentalMaxDuration, setRentalMaxDuration] = useState('');

  // Step 12: Online store
  const [slug, setSlug] = useState('');
  const [seoTitle, setSeoTitle] = useState('');
  const [seoDescription, setSeoDescription] = useState('');

  // Step 13: Marketplace
  const [marketplaceVisible, setMarketplaceVisible] = useState(true);
  const [marketplaceOwner, setMarketplaceOwner] = useState<'TECHBOUTIQUE' | 'SELLER'>('TECHBOUTIQUE');

  // Step 14: Channels
  const [channels, setChannels] = useState<string[]>(['pos', 'web', 'mobile', 'marketplace']);

  // Step 2: Media (image URLs)
  const [imageUrls, setImageUrls] = useState<string[]>([]);
  const [newImageUrl, setNewImageUrl] = useState('');

  // Derived
  const selectedCategory = useMemo(() => categories.find((c) => c.id === categoryId), [categoryId, categories]);
  const requiredAttributes = useMemo(
    () => selectedCategory?.attributes?.filter((a) => a.required) ?? [],
    [selectedCategory],
  );
  const variantAxesFromCategory = useMemo(
    () => selectedCategory?.attributes?.filter((a) => a.variantAxis) ?? [],
    [selectedCategory],
  );

  const canGoNext = useMemo(() => {
    if (step === 0) return !!productType;
    if (step === 1) return !!name.trim() && !!reference.trim() && !!categoryId;
    if (step === 2) return true; // media optional
    if (step === 3) return requiredAttributes.every((a) => !!attributes[a.key]?.trim());
    if (step === 4) return Number(price) > 0;
    if (step === 5) return true; // variants optional
    if (step === 6) return true; // stock optional
    return true;
  }, [step, productType, name, reference, categoryId, attributes, requiredAttributes, price]);

  function handleTypeChange(newType: ProductType) {
    const typeConfig = PRODUCT_TYPES.find((t) => t.value === newType);
    setProductType(newType);
    if (typeConfig) {
      setManageStock(typeConfig.manageStock);
      setHasVariants(typeConfig.hasVariants);
    }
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
      variants.map((v, i) => ({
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
        // Steps 7-11 fields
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

      const variantsData = generatedVariants.length > 0
        ? generatedVariants
        : [{ color: 'Standard', price: Number(price), status: 'active' as const, attributes: {} }];

      await onSave(productData, variantsData, Number(initialStock));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de l’enregistrement.');
    } finally {
      setLoading(false);
    }
  }

  // Compute completeness for current step
  const completeness = useMemo(() => {
    const product: any = {
      type: productType,
      name,
      reference,
      categoryId,
      price: Number(price) || 0,
      sku: reference,
      status: 'draft',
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
    const category = selectedCategory ? { id: selectedCategory.id, status: selectedCategory.status, attributes: selectedCategory.attributes } : undefined;
    const variants = generatedVariants.length > 0 ? generatedVariants as any : undefined;
    return validateProductCompleteness(product, category, variants);
  }, [productType, name, reference, categoryId, price, description, shortDescription, slug, seoTitle, seoDescription, marketplaceVisible, marketplaceOwner, condition, attributes, channels, manageStock, costPrice, promoPrice, selectedCategory, generatedVariants]);

  const currentStepIssues = useMemo(
    () => completeness.issues.filter((i) => i.step === step),
    [completeness, step],
  );

  const progressPercent = ((step + 1) / STEPS.length) * 100;

  return (
    <div className="space-y-4">
      {/* Progress bar — thème bleu nuit */}
      <div className="flex items-center gap-2">
        <div className="h-1.5 flex-1 rounded-full bg-[#1E293B] overflow-hidden">
          <div
            className="h-full rounded-full bg-[#FACC15] transition-all duration-300"
            style={{ width: `${progressPercent}%` }}
          />
        </div>
        <span className="text-[10px] font-bold text-slate-400 tabular-nums">
          {step + 1}/{STEPS.length}
        </span>
      </div>

      {/* Step navigation — stepper compact avec icônes */}
      <div className="flex items-center justify-between gap-2 overflow-x-auto pb-2">
        <button
          type="button"
          onClick={() => setStep((s) => Math.max(0, s - 1))}
          disabled={step === 0}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#334155] bg-[#1E293B] text-slate-300 disabled:opacity-30 hover:border-[#3B66F5] transition-colors"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>

        <div className="flex items-center gap-1 overflow-x-auto">
          {STEPS.map((s) => {
            const isCurrent = s.id === step;
            const isCompleted = completeness.stepsCompleted.includes(s.id);
            const Icon = s.icon;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => setStep(s.id)}
                className={`flex items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1.5 text-[10px] font-semibold transition-all ${
                  isCurrent
                    ? 'bg-[#FACC15] text-[#061A2C] shadow-sm'
                    : isCompleted
                      ? 'bg-[#064E3B]/40 text-[#34D399]'
                      : 'text-slate-400 hover:bg-[#1E293B] hover:text-slate-200'
                }`}
              >
                <Icon className="h-3 w-3" />
                {s.short}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => setStep((s) => Math.min(STEPS.length - 1, s + 1))}
          disabled={step === STEPS.length - 1 || !canGoNext}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#E2E8F0] bg-white text-slate-600 disabled:opacity-30 hover:border-[#3B6AF7] transition-colors"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>

      {/* Step content */}
      <div className="tb-dash-card p-5 space-y-5">
        {/* Step 0: Type */}
        {step === 0 && (
          <div className="space-y-4">
            <div>
              <h3 className="font-display text-sm font-bold text-[#FACC15]">Type de produit</h3>
              <p className="mt-1 text-xs text-slate-400">Sélectionnez la nature de l’article pour adapter le parcours.</p>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {PRODUCT_TYPES.map((pt) => (
                <button
                  key={pt.value}
                  type="button"
                  onClick={() => handleTypeChange(pt.value)}
                  className={`rounded-xl border p-4 text-left transition-all ${
                    productType === pt.value
                      ? 'border-[#FACC15] bg-[#FACC15]/10 shadow-[0_0_0_1px_rgba(250,204,21,0.4)]'
                      : 'border-[#1E293B] bg-[#111C32] hover:border-[#334155]'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-bold text-xs text-white">{pt.label}</span>
                    {productType === pt.value && (
                      <CheckCircle2 className="h-4 w-4 text-[#FACC15]" />
                    )}
                  </div>
                  <p className="text-[10px] text-slate-400">{pt.description}</p>
                </button>
              ))}
            </div>
            <div className="flex flex-col gap-3 pt-4 border-t border-[#1E293B]">
              <label className="flex items-center gap-3 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={manageStock}
                  onChange={(e) => setManageStock(e.target.checked)}
                  className="rounded border-[#334155] bg-[#1E293B] text-[#3B66F5] focus:ring-[#3B6AF7]"
                />
                <span className="text-xs font-semibold text-slate-300">Gérer le stock de cet article</span>
              </label>
              <label className="flex items-center gap-3 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={hasVariants}
                  onChange={(e) => setHasVariants(e.target.checked)}
                  className="rounded border-[#334155] bg-[#1E293B] text-[#3B66F5] focus:ring-[#3B6AF7]"
                />
                <span className="text-xs font-semibold text-slate-300">Ce produit possède des variantes</span>
              </label>
            </div>
          </div>
        )}

        {/* Step 1: Informations générales */}
        {step === 1 && (
          <div className="space-y-4">
            <h3 className="font-display text-sm font-bold text-[#0A2540]">Informations générales</h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Nom du produit *</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ex: Ordinateur portable Pro 16 pouces"
                  className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs focus:border-[#3B6AF7] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Référence interne *</label>
                <input
                  type="text"
                  value={reference}
                  onChange={(e) => setReference(e.target.value)}
                  placeholder="Ex: PROD-000001"
                  className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs focus:border-[#3B6AF7] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Marque</label>
                <input
                  type="text"
                  value={brand}
                  onChange={(e) => setBrand(e.target.value)}
                  placeholder="Ex: TechCorp"
                  className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs focus:border-[#3B6AF7] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Boutique *</label>
                <select
                  value={storeId}
                  onChange={(e) => setStoreId(e.target.value)}
                  className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs focus:border-[#3B6AF7] focus:outline-none"
                >
                  {stores
                    .filter((s) => staffUser.storeIds.includes(s.id))
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Catégorie *</label>
                <select
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs focus:border-[#3B6AF7] focus:outline-none"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">État du produit</label>
                <select
                  value={condition}
                  onChange={(e) => setCondition(e.target.value as typeof condition)}
                  className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs focus:border-[#3B6AF7] focus:outline-none"
                >
                  <option value="NEW">Neuf</option>
                  <option value="USED">Occasion</option>
                  <option value="REFURBISHED">Reconditionné</option>
                  <option value="DISPLAY">Article d’exposition</option>
                  <option value="DAMAGED">Endommagé</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Description courte</label>
                <input
                  type="text"
                  value={shortDescription}
                  onChange={(e) => setShortDescription(e.target.value)}
                  placeholder="Description courte pour les listes et cartes produit"
                  className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs focus:border-[#3B6AF7] focus:outline-none"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Description détaillée</label>
                <textarea
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Description détaillée du produit"
                  rows={3}
                  className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs focus:border-[#3B6AF7] focus:outline-none resize-none"
                />
              </div>
            </div>
          </div>
        )}

        {/* Step 2: Médias */}
        {step === 2 && (
          <div className="space-y-4">
            <h3 className="font-display text-sm font-bold text-[#0A2540]">Photos, médias et documents</h3>
            <div className="space-y-3">
              <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">
                Image principale / Galerie
              </label>
              <div className="flex gap-2">
                <input
                  type="url"
                  value={newImageUrl}
                  onChange={(e) => setNewImageUrl(e.target.value)}
                  placeholder="https://exemple.com/image.jpg"
                  className="flex-1 rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs focus:border-[#3B66F5] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (newImageUrl.trim()) {
                      setImageUrls((prev) => [...prev, newImageUrl.trim()]);
                      setNewImageUrl('');
                    }
                  }}
                  disabled={!newImageUrl.trim()}
                  className="rounded-xl bg-[#3B66F5] px-4 py-2 text-xs font-semibold text-white disabled:opacity-40"
                >
                  Ajouter
                </button>
              </div>
              {imageUrls.length > 0 && (
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
                  {imageUrls.map((url, i) => (
                    <div key={i} className="relative group">
                      {url && (
                        <img
                          src={url}
                          alt={`Image ${i + 1}`}
                          className="h-16 w-full rounded-lg object-cover border border-[#E2E8F0]"
                          onError={(e) => {
                            (e.target as HTMLImageElement).style.display = 'none';
                          }}
                        />
                      )}
                      <button
                        type="button"
                        onClick={() => setImageUrls((prev) => prev.filter((_, idx) => idx !== i))}
                        className="absolute top-0.5 right-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-red-500 text-white opacity-0 group-hover:opacity-100 transition-opacity"
                      >
                        ×
                      </button>
                      {i === 0 && (
                        <span className="absolute bottom-0.5 left-0.5 rounded bg-[#3B66F5] px-1 py-0.5 text-[8px] font-bold text-white">
                          Principale
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              )}
              <p className="text-[10px] text-slate-400">
                Ajoutez des URLs d'images. La première image sera l'image principale.
                Les médias peuvent aussi être ajoutés après la création du brouillon.
              </p>
            </div>
          </div>
        )}

        {/* Step 3: Attributs dynamiques */}
        {step === 3 && (
          <div className="space-y-4">
            <h3 className="font-display text-sm font-bold text-[#0A2540]">Caractéristiques et attributs</h3>
            {requiredAttributes.length > 0 ? (
              <div className="space-y-3">
                {requiredAttributes.map((attr) => (
                  <div key={attr.key}>
                    <label className="flex items-center gap-2 block text-[10px] font-bold text-slate-500 uppercase mb-1">
                      {attr.label}
                      <span className="text-[#DC2626]">*</span>
                    </label>
                    {attr.fieldType === 'select' || attr.values?.length > 0 ? (
                      <select
                        value={attributes[attr.key] || ''}
                        onChange={(e) => setAttributes((prev) => ({ ...prev, [attr.key]: e.target.value }))}
                        className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs focus:border-[#3B6AF7] focus:outline-none"
                      >
                        <option value="">Sélectionner...</option>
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
                        onChange={(e) => setAttributes((prev) => ({ ...prev, [attr.key]: e.target.value }))}
                        placeholder={attr.unit ? `En ${attr.unit}` : ''}
                        className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs focus:border-[#3B6AF7] focus:outline-none"
                      />
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <div className="rounded-xl bg-[#F8FAFC] p-4 text-center text-xs text-slate-500">
                Aucun attribut requis pour cette catégorie.
              </div>
            )}
          </div>
        )}

        {/* Step 4: Prix */}
        {step === 4 && (
          <div className="space-y-4">
            <h3 className="font-display text-sm font-bold text-[#0A2540]">Prix et fiscalité</h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Prix de vente (Ar) *</label>
                <input
                  type="number"
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  min="0"
                  className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs focus:border-[#3B6AF7] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">TVA (%)</label>
                <input
                  type="number"
                  value={tvaRate}
                  onChange={(e) => setTvaRate(e.target.value)}
                  min="0"
                  max="100"
                  className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs focus:border-[#3B6AF7] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Prix d'achat (Ar)</label>
                <input
                  type="number"
                  value={costPrice}
                  onChange={(e) => setCostPrice(e.target.value)}
                  min="0"
                  placeholder="Facultatif"
                  className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs focus:border-[#3B6AF7] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Prix de gros (Ar)</label>
                <input
                  type="number"
                  value={wholesalePrice}
                  onChange={(e) => setWholesalePrice(e.target.value)}
                  min="0"
                  placeholder="Facultatif"
                  className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs focus:border-[#3B6AF7] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Prix minimum (Ar)</label>
                <input
                  type="number"
                  value={minPrice}
                  onChange={(e) => setMinPrice(e.target.value)}
                  min="0"
                  placeholder="Facultatif"
                  className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs focus:border-[#3B6AF7] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Prix promotionnel (Ar)</label>
                <input
                  type="number"
                  value={promoPrice}
                  onChange={(e) => setPromoPrice(e.target.value)}
                  min="0"
                  placeholder="Facultatif"
                  className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs focus:border-[#3B6AF7] focus:outline-none"
                />
              </div>
            </div>
            {costPrice && Number(price) > 0 && Number(costPrice) > 0 && (
              <div className="rounded-xl bg-[#EFF6FF] p-3 text-xs">
                <span className="font-bold text-[#0A2540]">Marge estimée : </span>
                <span className={`font-bold ${Number(price) > Number(costPrice) ? 'text-[#16A34A]' : 'text-[#DC2626]'}`}>
                  {(((Number(price) - Number(costPrice)) / Number(costPrice)) * 100).toFixed(1)}%
                </span>
              </div>
            )}
          </div>
        )}

        {/* Step 5: Variantes */}
        {step === 5 && (
          <div className="space-y-4">
            <h3 className="font-display text-sm font-bold text-[#0A2540]">Variantes</h3>
            {hasVariants && variantAxesFromCategory.length > 0 ? (
              <div className="space-y-4">
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-2">Axes de variante</label>
                  <div className="flex flex-wrap gap-2">
                    {variantAxesFromCategory.map((attr) => (
                      <label
                        key={attr.key}
                        className={`flex items-center gap-2 cursor-pointer select-none rounded-full border px-3 py-1.5 text-xs font-semibold transition-all ${
                          variantAxes.includes(attr.key)
                            ? 'border-[#3B6AF7] bg-[#EFF6FF] text-[#3B6AF7]'
                            : 'border-[#E2E8F0] bg-white text-slate-600'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={variantAxes.includes(attr.key)}
                          onChange={(e) =>
                            setVariantAxes((prev) =>
                              e.target.checked ? [...prev, attr.key] : prev.filter((k) => k !== attr.key),
                            )
                          }
                          className="rounded border-[#E2E8F0] bg-white text-[#3B6AF7] focus:ring-[#3B6AF7]"
                        />
                        {attr.label}
                      </label>
                    ))}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleGenerateVariants}
                  disabled={variantAxes.length === 0}
                  className="rounded-xl bg-[#3B6AF7] px-4 py-2 text-xs font-semibold text-white disabled:opacity-40"
                >
                  Générer les variantes
                </button>
                {generatedVariants.length > 0 && (
                  <div className="overflow-x-auto rounded-xl border border-[#E2E8F0]">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[#F9FAFB] text-[#374151]">
                        <tr>
                          <th className="px-3 py-2 font-bold">Nom</th>
                          <th className="px-3 py-2 font-bold">SKU</th>
                          <th className="px-3 py-2 font-bold">Couleur</th>
                          <th className="px-3 py-2 font-bold">Taille</th>
                          <th className="px-3 py-2 font-bold text-right">Prix</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E2E8F0]">
                        {generatedVariants.map((v, i) => (
                          <tr key={i}>
                            <td className="px-3 py-2">{v.name}</td>
                            <td className="px-3 py-2 font-mono text-[10px]">{v.sku}</td>
                            <td className="px-3 py-2">{v.color}</td>
                            <td className="px-3 py-2">{v.size || '—'}</td>
                            <td className="px-3 py-2 text-right font-bold tabular-nums">
                              {v.price ?? 0}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            ) : (
              <div className="rounded-xl bg-[#F8FAFC] p-4 text-center text-xs text-slate-500">
                {hasVariants
                  ? 'Aucun axe de variante configuré pour cette catégorie. Ajoutez des attributs variantAxis dans la catégorie.'
                  : 'Les variantes ne sont pas activées pour ce produit.'}
              </div>
            )}
          </div>
        )}

        {/* Step 6: Stock */}
        {step === 6 && (
          <div className="space-y-4">
            <h3 className="font-display text-sm font-bold text-[#0A2540]">Stock et emplacements</h3>
            {manageStock ? (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Stock initial</label>
                  <input
                    type="number"
                    value={initialStock}
                    onChange={(e) => setInitialStock(e.target.value)}
                    min="0"
                    className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs focus:border-[#3B6AF7] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Seuil d'alerte</label>
                  <input
                    type="number"
                    value={alertThreshold}
                    onChange={(e) => setAlertThreshold(e.target.value)}
                    min="0"
                    className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs focus:border-[#3B6AF7] focus:outline-none"
                  />
                </div>
              </div>
            ) : (
              <div className="rounded-xl bg-[#F8FAFC] p-4 text-center text-xs text-slate-500">
                La gestion du stock est désactivée pour ce type de produit.
              </div>
            )}
          </div>
        )}

        {/* Step 7: Traceability */}
        {step === 7 && (
          <div className="space-y-4">
            <h3 className="font-display text-sm font-bold text-[#0A2540]">Identification, séries et lots</h3>
            <div className="space-y-3">
              <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Mode de traçabilité</label>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {[
                  { value: 'NONE', label: 'Aucun' },
                  { value: 'SERIAL', label: 'Numéro de série' },
                  { value: 'IMEI', label: 'IMEI' },
                  { value: 'BATCH', label: 'Lot / Batch' },
                ].map((mode) => (
                  <label
                    key={mode.value}
                    className={`flex items-center gap-2 cursor-pointer select-none rounded-xl border px-3 py-2 text-xs font-semibold transition-all ${
                      traceabilityMode === mode.value
                        ? 'border-[#3B6AF7] bg-[#EFF6FF] text-[#3B6AF7]'
                        : 'border-[#E2E8F0] bg-white text-slate-600'
                    }`}
                  >
                    <input
                      type="radio"
                      checked={traceabilityMode === mode.value}
                      onChange={() => setTraceabilityMode(mode.value as typeof traceabilityMode)}
                      className="text-[#3B6AF7] focus:ring-[#3B6AF7]"
                    />
                    {mode.label}
                  </label>
                ))}
              </div>
              <label className="flex items-center gap-3 cursor-pointer select-none pt-2">
                <input
                  type="checkbox"
                  checked={requiresSerialOrLot}
                  onChange={(e) => setRequiresSerialOrLot(e.target.checked)}
                  className="rounded border-[#E2E8F0] bg-white text-[#3B6AF7] focus:ring-[#3B6AF7]"
                />
                <span className="text-xs font-semibold text-slate-600">Ce produit nécessite une traçabilité par série ou lot</span>
              </label>
            </div>
          </div>
        )}

        {/* Step 8: Supplier */}
        {step === 8 && (
          <div className="space-y-4">
            <h3 className="font-display text-sm font-bold text-[#0A2540]">Fournisseur et approvisionnement</h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Fournisseur principal</label>
                <input
                  type="text"
                  value={supplierName}
                  onChange={(e) => setSupplierName(e.target.value)}
                  placeholder="Nom du fournisseur"
                  className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs focus:border-[#3B6AF7] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Référence fournisseur</label>
                <input
                  type="text"
                  value={supplierReference}
                  onChange={(e) => setSupplierReference(e.target.value)}
                  placeholder="Réf. chez le fournisseur"
                  className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs focus:border-[#3B6AF7] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Délai d'approvisionnement (jours)</label>
                <input
                  type="number"
                  value={leadTimeDays}
                  onChange={(e) => setLeadTimeDays(e.target.value)}
                  min="0"
                  placeholder="Ex: 7"
                  className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs focus:border-[#3B6AF7] focus:outline-none"
                />
              </div>
            </div>
          </div>
        )}

        {/* Step 9: Warranty */}
        {step === 9 && (
          <div className="space-y-4">
            <h3 className="font-display text-sm font-bold text-[#0A2540]">Garantie et SAV</h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Garantie (mois)</label>
                <input
                  type="number"
                  value={warrantyMonths}
                  onChange={(e) => setWarrantyMonths(e.target.value)}
                  min="0"
                  placeholder="Ex: 12"
                  className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs focus:border-[#3B6AF7] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Fournisseur de garantie</label>
                <select
                  value={warrantyProvider}
                  onChange={(e) => setWarrantyProvider(e.target.value)}
                  className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs focus:border-[#3B6AF7] focus:outline-none"
                >
                  <option value="">Sélectionner...</option>
                  <option value="constructeur">Constructeur</option>
                  <option value="fournisseur">Fournisseur</option>
                  <option value="techboutique">TechBoutique</option>
                </select>
              </div>
            </div>
          </div>
        )}

        {/* Step 10: Logistics */}
        {step === 10 && (
          <div className="space-y-4">
            <h3 className="font-display text-sm font-bold text-[#0A2540]">Logistique et dimensions</h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Poids (kg)</label>
                <input
                  type="number"
                  value={weight}
                  onChange={(e) => setWeight(e.target.value)}
                  min="0"
                  step="0.01"
                  placeholder="Ex: 1.5"
                  className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs focus:border-[#3B6AF7] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Dimensions colis (L×l×H en cm)</label>
                <div className="flex gap-2">
                  <input
                    type="number"
                    value={length}
                    onChange={(e) => setLength(e.target.value)}
                    min="0"
                    placeholder="L"
                    className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs focus:border-[#3B6AF7] focus:outline-none"
                  />
                  <input
                    type="number"
                    value={width}
                    onChange={(e) => setWidth(e.target.value)}
                    min="0"
                    placeholder="l"
                    className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs focus:border-[#3B6AF7] focus:outline-none"
                  />
                  <input
                    type="number"
                    value={height}
                    onChange={(e) => setHeight(e.target.value)}
                    min="0"
                    placeholder="H"
                    className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs focus:border-[#3B6AF7] focus:outline-none"
                  />
                </div>
              </div>
              <div className="sm:col-span-2 flex flex-wrap gap-4 pt-2">
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={fragile}
                    onChange={(e) => setFragile(e.target.checked)}
                    className="rounded border-[#E2E8F0] bg-white text-[#3B6AF7] focus:ring-[#3B6AF7]"
                  />
                  <span className="text-xs font-semibold text-slate-600">Fragile</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={deliveryEnabled}
                    onChange={(e) => setDeliveryEnabled(e.target.checked)}
                    className="rounded border-[#E2E8F0] bg-white text-[#3B6AF7] focus:ring-[#3B6AF7]"
                  />
                  <span className="text-xs font-semibold text-slate-600">Livraison autorisée</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={pickupEnabled}
                    onChange={(e) => setPickupEnabled(e.target.checked)}
                    className="rounded border-[#E2E8F0] bg-white text-[#3B6AF7] focus:ring-[#3B6AF7]"
                  />
                  <span className="text-xs font-semibold text-slate-600">Retrait boutique</span>
                </label>
              </div>
            </div>
          </div>
        )}

        {/* Step 11: Specific params */}
        {step === 11 && (
          <div className="space-y-4">
            <h3 className="font-display text-sm font-bold text-[#0A2540]">Paramètres spécifiques</h3>
            {productType === 'service' && (
              <div className="space-y-3">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Durée (minutes)</label>
                    <input
                      type="number"
                      value={serviceDuration}
                      onChange={(e) => setServiceDuration(e.target.value)}
                      min="0"
                      placeholder="Ex: 60"
                      className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs focus:border-[#3B6AF7] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Mode de prestation</label>
                    <select
                      value={serviceMode}
                      onChange={(e) => setServiceMode(e.target.value as typeof serviceMode)}
                      className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs focus:border-[#3B6AF7] focus:outline-none"
                    >
                      <option value="IN_STORE">En boutique</option>
                      <option value="ON_SITE">Chez le client</option>
                      <option value="REMOTE">À distance</option>
                      <option value="HYBRID">Hybride</option>
                    </select>
                  </div>
                </div>
              </div>
            )}
            {productType === 'subscription' && (
              <div className="space-y-3">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Périodicité</label>
                    <select
                      value={subscriptionPeriod}
                      onChange={(e) => setSubscriptionPeriod(e.target.value as typeof subscriptionPeriod)}
                      className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs focus:border-[#3B6AF7] focus:outline-none"
                    >
                      <option value="DAY">Journalier</option>
                      <option value="WEEK">Hebdomadaire</option>
                      <option value="MONTH">Mensuel</option>
                      <option value="QUARTER">Trimestriel</option>
                      <option value="SEMESTER">Semestriel</option>
                      <option value="YEAR">Annuel</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Prix récurrent (Ar)</label>
                    <input
                      type="number"
                      value={subscriptionPrice}
                      onChange={(e) => setSubscriptionPrice(e.target.value)}
                      min="0"
                      placeholder="Ex: 50000"
                      className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs focus:border-[#3B6AF7] focus:outline-none"
                    />
                  </div>
                </div>
              </div>
            )}
            {productType === 'digital' && (
              <div className="space-y-3">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Mode de livraison</label>
                    <select
                      value={digitalDeliveryMode}
                      onChange={(e) => setDigitalDeliveryMode(e.target.value as typeof digitalDeliveryMode)}
                      className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs focus:border-[#3B6AF7] focus:outline-none"
                    >
                      <option value="DOWNLOAD">Téléchargement</option>
                      <option value="LICENSE_KEY">Clé de licence</option>
                      <option value="EMAIL">Email</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Téléchargements max</label>
                    <input
                      type="number"
                      value={digitalMaxDownloads}
                      onChange={(e) => setDigitalMaxDownloads(e.target.value)}
                      min="0"
                      placeholder="Ex: 3"
                      className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs focus:border-[#3B6AF7] focus:outline-none"
                    />
                  </div>
                </div>
                {digitalDeliveryMode === 'LICENSE_KEY' && (
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Clé de licence</label>
                    <input
                      type="text"
                      value={digitalLicenseKey}
                      onChange={(e) => setDigitalLicenseKey(e.target.value)}
                      placeholder="Clé de licence ou pattern"
                      className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs focus:border-[#3B6AF7] focus:outline-none"
                    />
                  </div>
                )}
              </div>
            )}
            {productType === 'rental' && (
              <div className="space-y-3">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Unité de facturation</label>
                    <input
                      type="text"
                      value={rentalUnit}
                      onChange={(e) => setRentalUnit(e.target.value)}
                      placeholder="jour, heure, semaine..."
                      className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs focus:border-[#3B6AF7] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Tarif (Ar)</label>
                    <input
                      type="number"
                      value={rentalTariff}
                      onChange={(e) => setRentalTariff(e.target.value)}
                      min="0"
                      placeholder="Ex: 10000"
                      className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs focus:border-[#3B6AF7] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Caution (Ar)</label>
                    <input
                      type="number"
                      value={rentalCaution}
                      onChange={(e) => setRentalCaution(e.target.value)}
                      min="0"
                      placeholder="Ex: 50000"
                      className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs focus:border-[#3B6AF7] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Durée min (unités)</label>
                    <input
                      type="number"
                      value={rentalMinDuration}
                      onChange={(e) => setRentalMinDuration(e.target.value)}
                      min="0"
                      className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs focus:border-[#3B6AF7] focus:outline-none"
                    />
                  </div>
                </div>
              </div>
            )}
            {!['service', 'subscription', 'digital', 'rental'].includes(productType) && (
              <div className="rounded-xl bg-[#F8FAFC] p-4 text-center text-xs text-slate-500">
                Aucun paramètre spécifique requis pour ce type de produit.
              </div>
            )}
          </div>
        )}

        {/* Step 12: Boutique en ligne */}
        {step === 12 && (
          <div className="space-y-4">
            <h3 className="font-display text-sm font-bold text-[#0A2540]">Boutique en ligne</h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Slug (URL)</label>
                <input
                  type="text"
                  value={slug}
                  onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-'))}
                  placeholder="ex: ordinateur-portable-pro-16"
                  className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs focus:border-[#3B6AF7] focus:outline-none"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Méta-titre SEO</label>
                <input
                  type="text"
                  value={seoTitle}
                  onChange={(e) => setSeoTitle(e.target.value)}
                  placeholder="Titre pour les moteurs de recherche"
                  maxLength={60}
                  className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs focus:border-[#3B6AF7] focus:outline-none"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Méta-description SEO</label>
                <textarea
                  value={seoDescription}
                  onChange={(e) => setSeoDescription(e.target.value)}
                  placeholder="Description pour les moteurs de recherche"
                  rows={2}
                  maxLength={160}
                  className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs focus:border-[#3B6AF7] focus:outline-none resize-none"
                />
              </div>
            </div>
          </div>
        )}

        {/* Step 13: Marketplace */}
        {step === 13 && (
          <div className="space-y-4">
            <h3 className="font-display text-sm font-bold text-[#0A2540]">Marketplace</h3>
            <div className="space-y-3">
              <label className="flex items-center gap-3 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={marketplaceVisible}
                  onChange={(e) => setMarketplaceVisible(e.target.checked)}
                  className="rounded border-[#E2E8F0] bg-white text-[#3B6AF7] focus:ring-[#3B6AF7]"
                />
                <span className="text-xs font-semibold text-slate-600">Disponible sur la marketplace</span>
              </label>
              {marketplaceVisible && (
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Propriétaire</label>
                  <select
                    value={marketplaceOwner}
                    onChange={(e) => setMarketplaceOwner(e.target.value as typeof marketplaceOwner)}
                    className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs focus:border-[#3B6AF7] focus:outline-none"
                  >
                    <option value="TECHBOUTIQUE">TechBoutique (notre boutique)</option>
                    <option value="SELLER">Vendeur tiers (avec commission)</option>
                  </select>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Step 14: Canaux */}
        {step === 14 && (
          <div className="space-y-4">
            <h3 className="font-display text-sm font-bold text-[#0A2540]">Canaux de vente</h3>
            <div className="flex flex-wrap gap-2">
              {[
                { value: 'pos', label: 'POS (caisse)' },
                { value: 'web', label: 'Site web' },
                { value: 'mobile', label: 'App Android' },
                { value: 'marketplace', label: 'Marketplace' },
              ].map((ch) => (
                <label
                  key={ch.value}
                  className={`flex items-center gap-2 cursor-pointer select-none rounded-full border px-3 py-1.5 text-xs font-semibold transition-all ${
                    channels.includes(ch.value)
                      ? 'border-[#3B6AF7] bg-[#EFF6FF] text-[#3B6AF7]'
                      : 'border-[#E2E8F0] bg-white text-slate-600'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={channels.includes(ch.value)}
                    onChange={(e) =>
                      setChannels((prev) =>
                        e.target.checked ? [...prev, ch.value] : prev.filter((c) => c !== ch.value),
                      )
                    }
                    className="rounded border-[#E2E8F0] bg-white text-[#3B6AF7] focus:ring-[#3B6AF7]"
                  />
                  {ch.label}
                </label>
              ))}
            </div>
          </div>
        )}

        {/* Step 15: Résumé et publication */}
        {step === 15 && (
          <div className="space-y-4">
            <h3 className="font-display text-sm font-bold text-[#0A2540]">Résumé et publication</h3>

            {/* Completeness summary */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-[#E2E8F0] p-3">
                <div className="text-[10px] font-bold text-slate-500 uppercase">Erreurs bloquantes</div>
                <div className={`mt-1 font-display text-lg font-bold ${completeness.errorsCount > 0 ? 'text-[#DC2626]' : 'text-[#16A34A]'}`}>
                  {completeness.errorsCount}
                </div>
              </div>
              <div className="rounded-xl border border-[#E2E8F0] p-3">
                <div className="text-[10px] font-bold text-slate-500 uppercase">Avertissements</div>
                <div className="mt-1 font-display text-lg font-bold text-[#F59E0B]">
                  {completeness.warningsCount}
                </div>
              </div>
              <div className="rounded-xl border border-[#E2E8F0] p-3">
                <div className="text-[10px] font-bold text-slate-500 uppercase">Étapes complétées</div>
                <div className="mt-1 font-display text-lg font-bold text-[#3B6AF7]">
                  {completeness.stepsCompleted.length}/16
                </div>
              </div>
            </div>

            {/* Product summary */}
            <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-500">Nom</span>
                <span className="font-bold text-[#0A2540]">{name || '—'}</span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-500">Type</span>
                <span className="font-bold text-[#0A2540]">
                  {PRODUCT_TYPES.find((t) => t.value === productType)?.label}
                </span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-500">Référence</span>
                <span className="font-bold text-[#0A2540]">{reference || '—'}</span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-500">Catégorie</span>
                <span className="font-bold text-[#0A2540]">
                  {selectedCategory?.name || '—'}
                </span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-500">Prix</span>
                <span className="font-bold text-[#0A2540]">{price} Ar</span>
              </div>
              {generatedVariants.length > 0 && (
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-500">Variantes</span>
                  <span className="font-bold text-[#0A2540]">{generatedVariants.length} variante(s)</span>
                </div>
              )}
            </div>

            {/* Issues list */}
            {completeness.issues.length > 0 && (
              <div className="space-y-2">
                {completeness.issues.slice(0, 5).map((issue, i) => (
                  <div
                    key={i}
                    className={`flex items-start gap-2 rounded-xl p-3 text-xs ${
                      issue.level === 'error'
                        ? 'bg-red-50 text-[#DC2626]'
                        : issue.level === 'warning'
                          ? 'bg-yellow-50 text-[#F59E0B]'
                          : 'bg-blue-50 text-[#3B6AF7]'
                    }`}
                  >
                    {issue.level === 'error' ? (
                      <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                    ) : issue.level === 'warning' ? (
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                    ) : (
                      <Info className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                    )}
                    <span>{issue.message}</span>
                  </div>
                ))}
                {completeness.issues.length > 5 && (
                  <p className="text-[10px] text-slate-500 text-center">
                    +{completeness.issues.length - 5} autre(s) problème(s)
                  </p>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Step-specific issues */}
      {currentStepIssues.length > 0 && (
        <div className="space-y-2">
          {currentStepIssues.map((issue, i) => (
            <div
              key={i}
              className={`flex items-start gap-2 rounded-xl p-3 text-xs ${
                issue.level === 'error'
                  ? 'bg-red-50 text-[#DC2626]'
                  : issue.level === 'warning'
                    ? 'bg-yellow-50 text-[#F59E0B]'
                    : 'bg-blue-50 text-[#3B6AF7]'
              }`}
            >
              {issue.level === 'error' ? (
                <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
              ) : issue.level === 'warning' ? (
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
              ) : (
                <Info className="h-3.5 w-3.5 shrink-0 mt-0.5" />
              )}
              <span>{issue.message}</span>
            </div>
          ))}
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-[#DC2626]/30 bg-red-50 px-4 py-3 text-xs font-medium text-[#DC2626]">
          {error}
        </div>
      )}

      {/* Navigation buttons */}
      <div className="flex items-center justify-between gap-3 pt-4 border-t border-[#E2E8F0]">
        <button
          type="button"
          onClick={() => setStep((s) => Math.max(0, s - 1))}
          disabled={step === 0}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2E8F0] bg-white px-4 py-2 text-xs font-semibold text-slate-600 disabled:opacity-30 hover:border-[#3B6AF7] transition-colors"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
          Précédent
        </button>

        {completeness.issues.length > 0 && (
          <div className="rounded-lg bg-amber-50 px-3 py-2 text-[11px] font-medium text-amber-700 dark:bg-amber-950/50 dark:text-amber-200">
            À compléter : {completeness.issues.slice(0, 3).map((i) => i.message).join(' · ')}
          </div>
        )}

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => handleSave(false)}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2E8F0] bg-white px-4 py-2 text-xs font-semibold text-slate-600 hover:border-[#3B6AF7] transition-colors disabled:opacity-30"
          >
            <Save className="h-3.5 w-3.5" />
            Brouillon
          </button>
          {step === 15 ? (
            <>
              <button
                type="button"
                onClick={() => handleSave(false)}
                disabled={loading}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2E8F0] bg-white px-4 py-2 text-xs font-semibold text-slate-600 hover:border-[#3B6AF7] transition-colors disabled:opacity-30"
              >
                <Save className="h-3.5 w-3.5" />
                Enregistrer
              </button>
              <button
                type="button"
                onClick={() => handleSave(true)}
                disabled={loading || !completeness.canPublish}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#3B6AF7] px-5 py-2.5 text-xs font-semibold text-white shadow-md hover:bg-[#2563EB] disabled:opacity-40 disabled:cursor-not-allowed transition-all"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                {loading ? 'Publication...' : 'Enregistrer et publier'}
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setStep((s) => Math.min(STEPS.length - 1, s + 1))}
              disabled={!canGoNext}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#3B6AF7] px-5 py-2.5 text-xs font-semibold text-white shadow-md hover:bg-[#2563EB] disabled:opacity-40 disabled:cursor-not-allowed transition-all"
            >
              Suivant
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}