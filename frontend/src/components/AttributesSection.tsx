import React, { useMemo, useState } from 'react';
import {
  Plus,
  Search,
  Filter,
  MoreHorizontal,
  Edit as EditIcon,
  Trash2,
  Tag,
  Type,
  Hash,
  ToggleLeft,
  List,
  Calendar,
  Scale,
  X,
} from 'lucide-react';
import type { AttributeDefinition, Category, Product, PublicStaffUser } from '../../../shared/types.ts';
import { apiRequest } from '../lib/api.ts';

interface AttributesSectionProps {
  staffUser: PublicStaffUser;
  categories: Category[];
  products: Product[];
  canManage: boolean;
  onReload: () => Promise<void>;
  onNotify: (msg: { type: 'ok' | 'err'; text: string }) => void;
}

type ValidFieldType = NonNullable<AttributeDefinition['fieldType']>;

interface AttributeRow extends AttributeDefinition {
  categoryId: string;
  categoryName: string;
  categoryVersion?: number;
  categories: string[];
}

const ATTR_TYPES: Array<{ value: ValidFieldType; label: string; shortLabel: string; icon: React.ComponentType<{ className?: string }>; color: string }> = [
  { value: 'text', label: 'Texte', shortLabel: 'Texte', icon: Type, color: 'bg-blue-50 text-blue-700' },
  { value: 'number', label: 'Nombre', shortLabel: 'Nombre', icon: Hash, color: 'bg-green-50 text-green-700' },
  { value: 'select', label: 'Liste simple', shortLabel: 'Liste', icon: List, color: 'bg-purple-50 text-purple-700' },
  { value: 'multiselect', label: 'Liste multiple', shortLabel: 'Multi', icon: List, color: 'bg-purple-50 text-purple-700' },
  { value: 'boolean', label: 'Oui / Non', shortLabel: 'Booléen', icon: ToggleLeft, color: 'bg-slate-100 text-slate-700' },
  { value: 'date', label: 'Date', shortLabel: 'Date', icon: Calendar, color: 'bg-orange-50 text-orange-700' },
];

export function AttributesSection({
  categories,
  products,
  canManage,
  onReload,
  onNotify,
}: AttributesSectionProps) {
  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [showFiltersPanel, setShowFiltersPanel] = useState(false);
  const [onlyFilterable, setOnlyFilterable] = useState(false);
  const [onlyComparable, setOnlyComparable] = useState(false);
  const [onlyVariant, setOnlyVariant] = useState(false);
  const [onlyRequired, setOnlyRequired] = useState(false);

  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<{ categoryId: string; key: string; version?: number } | null>(null);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);

  // Create / edit form state
  const [formKey, setFormKey] = useState('');
  const [formLabel, setFormLabel] = useState('');
  const [formFieldType, setFormFieldType] = useState<ValidFieldType>('text');
  const [formValues, setFormValues] = useState('');
  const [formUnit, setFormUnit] = useState('');
  const [formRequired, setFormRequired] = useState(false);
  const [formFilterable, setFormFilterable] = useState(false);
  const [formComparable, setFormComparable] = useState(false);
  const [formVariantAxis, setFormVariantAxis] = useState(false);
  const [formCategoryId, setFormCategoryId] = useState(categories[0]?.id || '');

  // Flatten attributes while keeping their owning category for editing/filtering
  const allAttributes = useMemo<AttributeRow[]>(() => {
    const rows: AttributeRow[] = [];
    for (const cat of categories) {
      for (const attr of cat.attributes ?? []) {
        rows.push({
          ...attr,
          categoryId: cat.id,
          categoryName: cat.name,
          categoryVersion: cat.version,
          categories: [cat.name],
        });
      }
    }
    return rows;
  }, [categories]);

  const usageCount = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of products) {
      for (const key of Object.keys(p.attributes ?? {})) {
        const norm = key.toLowerCase();
        map.set(norm, (map.get(norm) ?? 0) + 1);
      }
    }
    return map;
  }, [products]);

  const activeExtraFiltersCount =
    (onlyFilterable ? 1 : 0) +
    (onlyComparable ? 1 : 0) +
    (onlyVariant ? 1 : 0) +
    (onlyRequired ? 1 : 0);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allAttributes.filter((a) => {
      if (categoryFilter !== 'all' && a.categoryId !== categoryFilter) return false;
      if (typeFilter !== 'all' && (a.fieldType ?? 'text') !== typeFilter) return false;
      if (onlyFilterable && !a.filterable) return false;
      if (onlyComparable && !a.comparable) return false;
      if (onlyVariant && !a.variantAxis) return false;
      if (onlyRequired && !a.required) return false;
      if (q && !`${a.label} ${a.key} ${a.categoryName} ${a.unit ?? ''}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [allAttributes, query, categoryFilter, typeFilter, onlyFilterable, onlyComparable, onlyVariant, onlyRequired]);

  const categoriesWithAttrs = useMemo(() => {
    const ids = new Set(allAttributes.map((a) => a.categoryId));
    return categories.filter((c) => ids.has(c.id));
  }, [categories, allAttributes]);

  function resetForm() {
    setEditing(null);
    setFormKey('');
    setFormLabel('');
    setFormFieldType('text');
    setFormValues('');
    setFormUnit('');
    setFormRequired(false);
    setFormFilterable(false);
    setFormComparable(false);
    setFormVariantAxis(false);
    setFormCategoryId(categories[0]?.id || '');
  }

  function openCreate() {
    resetForm();
    if (categoryFilter !== 'all') setFormCategoryId(categoryFilter);
    setShowForm(true);
    setOpenMenuId(null);
  }

  function openEdit(attr: AttributeRow) {
    setEditing({ categoryId: attr.categoryId, key: attr.key, version: attr.categoryVersion });
    setFormKey(attr.key);
    setFormLabel(attr.label);
    setFormFieldType((attr.fieldType ?? 'text') as ValidFieldType);
    setFormValues((attr.values ?? []).join(', '));
    setFormUnit(attr.unit ?? '');
    setFormRequired(Boolean(attr.required));
    setFormFilterable(Boolean(attr.filterable));
    setFormComparable(Boolean(attr.comparable));
    setFormVariantAxis(Boolean(attr.variantAxis));
    setFormCategoryId(attr.categoryId);
    setShowForm(true);
    setOpenMenuId(null);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const values = formValues.split(',').map((v) => v.trim()).filter(Boolean);
    if (!formCategoryId) {
      onNotify({ type: 'err', text: 'Sélectionnez une catégorie.' });
      return;
    }

    try {
      if (editing) {
        await apiRequest(`/attributes/${editing.categoryId}/${encodeURIComponent(editing.key)}`, {
          method: 'PATCH',
          body: JSON.stringify({
            label: formLabel.trim(),
            fieldType: formFieldType,
            values,
            unit: formUnit.trim() || '',
            required: formRequired,
            filterable: formFilterable,
            comparable: formComparable,
            variantAxis: formVariantAxis,
            version: editing.version,
          }),
        });
        onNotify({ type: 'ok', text: `Attribut "${formLabel.trim()}" mis à jour.` });
      } else {
        await apiRequest('/attributes', {
          method: 'POST',
          body: JSON.stringify({
            categoryId: formCategoryId,
            attribute: {
              key: formKey.trim(),
              label: formLabel.trim(),
              fieldType: formFieldType,
              values,
              filterable: formFilterable,
              unit: formUnit.trim() || undefined,
              required: formRequired,
              order: allAttributes.length + 1,
              storeVisible: true,
              variantAxis: formVariantAxis,
              comparable: formComparable,
            },
          }),
        });
        onNotify({ type: 'ok', text: 'Attribut créé avec succès.' });
      }
      resetForm();
      setShowForm(false);
      await onReload();
    } catch (err) {
      onNotify({ type: 'err', text: err instanceof Error ? err.message : 'Erreur lors de l’enregistrement.' });
    }
  }

  async function handleDelete(attr: AttributeRow) {
    setOpenMenuId(null);
    try {
      await apiRequest(`/attributes/${attr.categoryId}/${encodeURIComponent(attr.key)}`, {
        method: 'DELETE',
      });
      await onReload();
      onNotify({ type: 'ok', text: `Attribut "${attr.label}" supprimé.` });
    } catch (err) {
      onNotify({ type: 'err', text: err instanceof Error ? err.message : 'Suppression refusée.' });
    }
  }

  const formatTypeDisplay = (attr: AttributeDefinition) => {
    const label = ATTR_TYPES.find((t) => t.value === (attr.fieldType ?? 'text'))?.shortLabel ?? 'Texte';
    return attr.unit ? `${label} · ${attr.unit}` : label;
  };

  const typeIcon = (fieldType?: string) =>
    ATTR_TYPES.find((a) => a.value === (fieldType ?? 'text'))?.icon ?? Type;

  const typeColor = (fieldType?: string) =>
    ATTR_TYPES.find((a) => a.value === (fieldType ?? 'text'))?.color ?? 'bg-slate-100 text-slate-700';

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Header matching mockup */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2.5 font-display text-2xl font-extrabold text-[#4C1D95] sm:text-3xl">
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EDE9FE] text-[#5B21B6]">
              <Tag className="h-5 w-5" />
            </span>
            <span>Attributs</span>
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Caractéristiques techniques de votre catalogue ({allAttributes.length}).
          </p>
        </div>

        {canManage && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#0B6EF3] px-5 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#0959C7] sm:w-auto sm:py-2.5"
          >
            <Plus className="h-4 w-4" />
            Ajouter un attribut
          </button>
        )}
      </div>

      {/* Create / Edit form */}
      {showForm && canManage && (
        <form onSubmit={handleSubmit} className="tb-dash-card space-y-4 border-[#BFDBFE] p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#0A2540]">
              {editing ? `Modifier l’attribut : ${editing.key}` : 'Ajouter un attribut'}
            </h2>
            <button
              type="button"
              onClick={() => { setShowForm(false); resetForm(); }}
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              aria-label="Fermer le formulaire"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase text-slate-500">Nom *</label>
              <input
                type="text"
                required
                value={formLabel}
                onChange={(e) => setFormLabel(e.target.value)}
                placeholder="Ex : Mémoire RAM"
                className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs focus:border-[#0B6EF3] focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase text-slate-500">Code *</label>
              <input
                type="text"
                required
                disabled={Boolean(editing)}
                value={formKey}
                onChange={(e) => setFormKey(e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, '_'))}
                placeholder="Ex : RAM"
                className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 font-mono text-xs uppercase focus:border-[#0B6EF3] focus:outline-none disabled:bg-slate-50 disabled:text-slate-400"
              />
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase text-slate-500">Type</label>
              <select
                value={formFieldType}
                onChange={(e) => setFormFieldType(e.target.value as ValidFieldType)}
                className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs focus:border-[#0B6EF3] focus:outline-none"
              >
                {ATTR_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase text-slate-500">Catégorie</label>
              <select
                value={formCategoryId}
                disabled={Boolean(editing)}
                onChange={(e) => setFormCategoryId(e.target.value)}
                className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs focus:border-[#0B6EF3] focus:outline-none disabled:bg-slate-50 disabled:text-slate-400"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase text-slate-500">Unité</label>
              <input
                type="text"
                value={formUnit}
                onChange={(e) => setFormUnit(e.target.value)}
                placeholder="Ex : Go, MP, W..."
                className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs focus:border-[#0B6EF3] focus:outline-none"
              />
            </div>
            {(formFieldType === 'select' || formFieldType === 'multiselect') && (
              <div className="sm:col-span-2 lg:col-span-3">
                <label className="mb-1 block text-[10px] font-bold uppercase text-slate-500">
                  Valeurs (séparées par virgule)
                </label>
                <input
                  type="text"
                  value={formValues}
                  onChange={(e) => setFormValues(e.target.value)}
                  placeholder="Ex : 8 Go, 16 Go, 32 Go"
                  className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs focus:border-[#0B6EF3] focus:outline-none"
                />
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-4 pt-1">
            <label className="flex cursor-pointer select-none items-center gap-2">
              <input
                type="checkbox"
                checked={formFilterable}
                onChange={(e) => setFormFilterable(e.target.checked)}
                className="rounded border-[#E2E8F0] text-[#0B6EF3]"
              />
              <span className="text-xs font-semibold text-slate-700">Filtrable</span>
            </label>
            <label className="flex cursor-pointer select-none items-center gap-2">
              <input
                type="checkbox"
                checked={formComparable}
                onChange={(e) => setFormComparable(e.target.checked)}
                className="rounded border-[#E2E8F0] text-[#16A34A]"
              />
              <span className="text-xs font-semibold text-slate-700">Comparable</span>
            </label>
            <label className="flex cursor-pointer select-none items-center gap-2">
              <input
                type="checkbox"
                checked={formRequired}
                onChange={(e) => setFormRequired(e.target.checked)}
                className="rounded border-[#E2E8F0] text-[#DC2626]"
              />
              <span className="text-xs font-semibold text-slate-700">Obligatoire</span>
            </label>
            <label className="flex cursor-pointer select-none items-center gap-2">
              <input
                type="checkbox"
                checked={formVariantAxis}
                onChange={(e) => setFormVariantAxis(e.target.checked)}
                className="rounded border-[#E2E8F0] text-[#5B21B6]"
              />
              <span className="text-xs font-semibold text-slate-700">Axe de variante</span>
            </label>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => { setShowForm(false); resetForm(); }}
              className="rounded-xl border border-[#E2E8F0] px-4 py-2 text-xs font-semibold text-slate-600"
            >
              Annuler
            </button>
            <button
              type="submit"
              className="rounded-xl bg-[#0B6EF3] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0959C7]"
            >
              {editing ? 'Mettre à jour' : 'Enregistrer'}
            </button>
          </div>
        </form>
      )}

      {/* Search & Filters Card matching mockup */}
      <div className="rounded-2xl border border-[#E2E8F0] bg-white p-3.5 shadow-sm space-y-2.5">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Rechercher un attribut..."
            className="w-full rounded-xl border border-[#E2E8F0] bg-[#FAFBFD] py-2.5 pl-9 pr-3 text-sm text-[#0A2540] outline-none focus:border-[#0B6EF3] focus:bg-white"
          />
        </div>

        <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:items-center">
          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-1 sm:gap-2">
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              aria-label="Filtrer par catégorie"
              className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-medium text-[#0A2540] outline-none focus:border-[#0B6EF3] sm:w-auto sm:min-w-[180px]"
            >
              <option value="all">Toutes les catégories</option>
              {categoriesWithAttrs.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>

            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              aria-label="Filtrer par type"
              className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-medium text-[#0A2540] outline-none focus:border-[#0B6EF3] sm:w-auto sm:min-w-[150px]"
            >
              <option value="all">Tous les types</option>
              {ATTR_TYPES.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={() => setShowFiltersPanel((v) => !v)}
            className={`inline-flex w-full items-center justify-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors sm:w-auto ${
              showFiltersPanel || activeExtraFiltersCount > 0
                ? 'border-[#0B6EF3] bg-[#EFF6FF] text-[#0B6EF3]'
                : 'border-[#0B6EF3]/60 bg-white text-[#0B6EF3] hover:bg-[#EFF6FF]'
            }`}
          >
            <Filter className="h-3.5 w-3.5" />
            Filtres
            {activeExtraFiltersCount > 0 && (
              <span className="tabular-nums">({activeExtraFiltersCount})</span>
            )}
          </button>
        </div>

        {showFiltersPanel && (
          <div className="flex flex-wrap items-center gap-2 border-t border-[#E2E8F0] pt-2.5">
            <button
              type="button"
              onClick={() => setOnlyFilterable((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                onlyFilterable
                  ? 'border-[#93C5FD] bg-[#DBEAFE] text-[#1D4ED8]'
                  : 'border-[#E2E8F0] bg-white text-slate-600'
              }`}
            >
              <Filter className="h-3 w-3" />
              Filtrable
            </button>
            <button
              type="button"
              onClick={() => setOnlyComparable((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                onlyComparable
                  ? 'border-[#86EFAC] bg-[#DCFCE7] text-[#15803D]'
                  : 'border-[#E2E8F0] bg-white text-slate-600'
              }`}
            >
              <Scale className="h-3 w-3" />
              Comparable
            </button>
            <button
              type="button"
              onClick={() => setOnlyVariant((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                onlyVariant
                  ? 'border-[#C4B5FD] bg-[#EDE9FE] text-[#5B21B6]'
                  : 'border-[#E2E8F0] bg-white text-slate-600'
              }`}
            >
              Variante
            </button>
            <button
              type="button"
              onClick={() => setOnlyRequired((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                onlyRequired
                  ? 'border-[#FCA5A5] bg-[#FEE2E2] text-[#B91C1C]'
                  : 'border-[#E2E8F0] bg-white text-slate-600'
              }`}
            >
              Obligatoire
            </button>
            {activeExtraFiltersCount > 0 && (
              <button
                type="button"
                onClick={() => {
                  setOnlyFilterable(false);
                  setOnlyComparable(false);
                  setOnlyVariant(false);
                  setOnlyRequired(false);
                }}
                className="ml-auto text-xs font-semibold text-[#0B6EF3] hover:underline"
              >
                Réinitialiser
              </button>
            )}
          </div>
        )}
      </div>

      {/* Mobile Cards List matching mockup */}
      <div className="space-y-3 md:hidden">
        {filtered.map((attr) => {
          const rowId = `${attr.categoryId}:${attr.key}`;
          const menuOpen = openMenuId === rowId;
          return (
            <div
              key={rowId}
              className="relative rounded-2xl border border-[#E2E8F0] bg-white p-4 shadow-sm"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="text-base font-extrabold text-[#4C1D95]">{attr.label}</h3>
                  <p className="mt-0.5 text-xs text-slate-600">
                    Code : <span className="font-semibold text-[#0A2540]">{attr.key}</span>
                  </p>
                  <p className="mt-0.5 text-xs text-slate-600">
                    Catégorie : <span className="font-medium text-[#0A2540]">{attr.categoryName}</span>
                    {' | '}
                    Type : <span className="font-medium text-[#0A2540]">{formatTypeDisplay(attr)}</span>
                  </p>
                </div>

                {canManage && (
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setOpenMenuId(menuOpen ? null : rowId)}
                      aria-label={`Actions pour ${attr.label}`}
                      className="rounded-lg border border-[#E2E8F0] bg-white p-1.5 text-slate-600 hover:bg-slate-50"
                    >
                      <MoreHorizontal className="h-4 w-4" />
                    </button>
                    {menuOpen && (
                      <div className="absolute right-0 top-9 z-20 w-36 rounded-xl border border-[#E2E8F0] bg-white p-1 shadow-lg">
                        <button
                          type="button"
                          onClick={() => openEdit(attr)}
                          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-semibold text-[#0A2540] hover:bg-slate-50"
                        >
                          <EditIcon className="h-3.5 w-3.5 text-[#0B6EF3]" />
                          Modifier
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDelete(attr)}
                          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-semibold text-[#DC2626] hover:bg-red-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Supprimer
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {(attr.filterable || attr.comparable || attr.variantAxis || attr.required) && (
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {attr.filterable && (
                    <span className="inline-flex items-center gap-1 rounded-lg bg-[#DBEAFE] px-2.5 py-1 text-[11px] font-semibold text-[#1D4ED8]">
                      <Filter className="h-3 w-3" />
                      Filtrable
                    </span>
                  )}
                  {attr.comparable && (
                    <span className="inline-flex items-center gap-1 rounded-lg bg-[#DCFCE7] px-2.5 py-1 text-[11px] font-semibold text-[#15803D]">
                      <Scale className="h-3 w-3" />
                      Comparable
                    </span>
                  )}
                  {attr.variantAxis && (
                    <span className="inline-flex items-center rounded-lg bg-[#EDE9FE] px-2.5 py-1 text-[11px] font-semibold text-[#5B21B6]">
                      Variante
                    </span>
                  )}
                  {attr.required && (
                    <span className="inline-flex items-center rounded-lg bg-[#FEE2E2] px-2.5 py-1 text-[11px] font-semibold text-[#B91C1C]">
                      Obligatoire
                    </span>
                  )}
                </div>
              )}
            </div>
          );
        })}

        {filtered.length === 0 && (
          <div className="rounded-2xl border border-dashed border-[#CBD5E1] bg-white p-6 text-center text-xs text-slate-500">
            Aucun attribut trouvé pour ces critères.
          </div>
        )}
      </div>

      {/* Desktop Table */}
      <div className="tb-dash-card hidden overflow-x-auto md:block">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-[#E2E8F0] bg-[#F9FAFB] text-slate-500">
            <tr>
              <th className="px-4 py-3 font-bold">Nom</th>
              <th className="px-4 py-3 font-bold">Code</th>
              <th className="px-4 py-3 font-bold">Catégorie</th>
              <th className="px-4 py-3 font-bold">Type</th>
              <th className="px-4 py-3 text-right font-bold">Produits</th>
              <th className="px-4 py-3 font-bold">Propriétés</th>
              <th className="px-4 py-3 text-right font-bold">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E2E8F0]">
            {filtered.map((attr) => {
              const Icon = typeIcon(attr.fieldType);
              const count = usageCount.get(attr.key.toLowerCase()) ?? 0;
              const rowId = `${attr.categoryId}:${attr.key}`;
              return (
                <tr key={rowId} className="transition-colors hover:bg-[#F9FAFB]">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <span className={`flex h-7 w-7 items-center justify-center rounded-lg ${typeColor(attr.fieldType)}`}>
                        <Icon className="h-3.5 w-3.5" />
                      </span>
                      <span className="font-bold text-[#4C1D95]">{attr.label}</span>
                    </div>
                  </td>
                  <td className="px-4 py-2.5 font-mono text-[11px] font-semibold text-slate-600">{attr.key}</td>
                  <td className="px-4 py-2.5 text-slate-600">{attr.categoryName}</td>
                  <td className="px-4 py-2.5">
                    <span className={`rounded-lg px-2 py-0.5 text-[11px] font-semibold ${typeColor(attr.fieldType)}`}>
                      {formatTypeDisplay(attr)}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-right font-bold tabular-nums text-[#0A2540]">
                    {count}
                  </td>
                  <td className="px-4 py-2.5">
                    <div className="flex flex-wrap gap-1.5">
                      {attr.filterable && (
                        <span className="inline-flex items-center gap-1 rounded-lg bg-[#DBEAFE] px-2 py-0.5 text-[10px] font-bold text-[#1D4ED8]">
                          <Filter className="h-2.5 w-2.5" />
                          Filtrable
                        </span>
                      )}
                      {attr.comparable && (
                        <span className="inline-flex items-center gap-1 rounded-lg bg-[#DCFCE7] px-2 py-0.5 text-[10px] font-bold text-[#15803D]">
                          <Scale className="h-2.5 w-2.5" />
                          Comparable
                        </span>
                      )}
                      {attr.variantAxis && (
                        <span className="rounded-lg bg-[#EDE9FE] px-2 py-0.5 text-[10px] font-bold text-[#5B21B6]">
                          Variante
                        </span>
                      )}
                      {attr.required && (
                        <span className="rounded-lg bg-[#FEE2E2] px-2 py-0.5 text-[10px] font-bold text-[#B91C1C]">
                          Obligatoire
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-2.5">
                    <div className="flex items-center justify-end gap-1">
                      <button
                        type="button"
                        onClick={() => openEdit(attr)}
                        disabled={!canManage}
                        aria-label={`Modifier ${attr.label}`}
                        className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-blue-50 hover:text-[#0B6EF3] disabled:opacity-30"
                      >
                        <EditIcon className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(attr)}
                        disabled={!canManage}
                        aria-label={`Supprimer ${attr.label}`}
                        className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-red-50 hover:text-[#DC2626] disabled:opacity-30"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-xs text-slate-400">
                  Aucun attribut trouvé. Créez votre premier attribut pour construire un catalogue dynamique.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}