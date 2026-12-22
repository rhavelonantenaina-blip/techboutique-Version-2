import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Plus,
  Search,
  SlidersHorizontal,
  MoreHorizontal,
  Edit3,
  Trash2,
  Copy,
  ListChecks,
  Power,
  PowerOff,
  Layers,
  Type,
  Hash,
  ToggleLeft,
  List,
  Palette,
  Calendar,
  Link,
  FileText,
  Image,
  X,
  Check,
  AlertTriangle,
  EyeOff,
} from 'lucide-react';
import type { AttributeDefinition, Category, Product, PublicStaffUser } from '../../../shared/types.ts';
import { apiRequest } from '../lib/api.ts';

interface AttributesSectionProps {
  staffUser: PublicStaffUser;
  categories: Category[];
  products: Product[];
  canManage: boolean;
  canEdit?: boolean;
  canDelete?: boolean;
  canManageValues?: boolean;
  canToggleStatus?: boolean;
  onReload: () => Promise<void>;
  onNotify: (msg: { type: 'ok' | 'err'; text: string }) => void;
}

type FieldType = NonNullable<AttributeDefinition['fieldType']>;

interface AttributeCategoryLink {
  categoryId: string;
  categoryName: string;
  version: number;
  attr: AttributeDefinition;
  active: boolean;
  usageCount: number;
}

interface AggregatedAttribute {
  key: string;
  label: string;
  fieldType: FieldType;
  unit?: string;
  groupId?: string;
  description?: string;
  placeholder?: string;
  defaultValue?: string;
  order: number;
  values: string[];
  filterable: boolean;
  comparable: boolean;
  required: boolean;
  variantAxis: boolean;
  storeVisible: boolean;
  active: boolean;
  totalUsage: number;
  categoryLinks: AttributeCategoryLink[];
}

interface AttributeFormState {
  key: string;
  label: string;
  fieldType: FieldType;
  unit: string;
  groupId: string;
  order: string;
  description: string;
  placeholder: string;
  defaultValue: string;
  valuesText: string;
  required: boolean;
  filterable: boolean;
  comparable: boolean;
  variantAxis: boolean;
  storeVisible: boolean;
  active: boolean;
  categoryIds: string[];
}

const ATTR_TYPES: Array<{
  value: FieldType;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  color: string;
}> = [
  { value: 'text', label: 'Texte court', icon: Type, color: 'bg-blue-50 text-blue-700' },
  { value: 'textarea', label: 'Texte long', icon: FileText, color: 'bg-sky-50 text-sky-700' },
  { value: 'number', label: 'Nombre', icon: Hash, color: 'bg-emerald-50 text-emerald-700' },
  { value: 'select', label: 'Liste simple', icon: List, color: 'bg-violet-50 text-violet-700' },
  { value: 'multiselect', label: 'Liste multiple', icon: List, color: 'bg-purple-50 text-purple-700' },
  { value: 'boolean', label: 'Oui / Non', icon: ToggleLeft, color: 'bg-slate-100 text-slate-700' },
  { value: 'color', label: 'Couleur', icon: Palette, color: 'bg-pink-50 text-pink-700' },
  { value: 'date', label: 'Date', icon: Calendar, color: 'bg-amber-50 text-amber-700' },
  { value: 'url', label: 'URL', icon: Link, color: 'bg-cyan-50 text-cyan-700' },
  { value: 'file', label: 'Fichier', icon: FileText, color: 'bg-slate-100 text-slate-700' },
  { value: 'image', label: 'Image', icon: Image, color: 'bg-rose-50 text-rose-700' },
];

const UNIT_SUGGESTIONS = [
  'Go',
  'Mo',
  'To',
  'kg',
  'g',
  'm',
  'cm',
  'mm',
  'L',
  'mL',
  'W',
  'kW',
  'Mbps',
  'Gbps',
  'h',
  'j',
  'mois',
  'pc',
  'pouces',
  'Hz',
  'mAh',
  'V',
];

function slugifyAttributeKey(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
}

function supportsPredefinedValues(fieldType: FieldType): boolean {
  return fieldType === 'select' || fieldType === 'multiselect' || fieldType === 'color';
}

function getTypeMeta(fieldType?: string) {
  return ATTR_TYPES.find((t) => t.value === (fieldType ?? 'text')) ?? ATTR_TYPES[0];
}

function formatValuesList(raw: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(/[\n,;]+/)) {
    const trimmed = part.trim();
    if (trimmed && !seen.has(trimmed)) {
      seen.add(trimmed);
      out.push(trimmed);
    }
  }
  return out;
}

function buildEmptyForm(defaultCategoryId: string, nextOrder: number): AttributeFormState {
  return {
    key: '',
    label: '',
    fieldType: 'text',
    unit: '',
    groupId: '',
    order: String(nextOrder),
    description: '',
    placeholder: '',
    defaultValue: '',
    valuesText: '',
    required: false,
    filterable: false,
    comparable: false,
    variantAxis: false,
    storeVisible: true,
    active: true,
    categoryIds: defaultCategoryId ? [defaultCategoryId] : [],
  };
}

function buildFormFromLink(link: AttributeCategoryLink): AttributeFormState {
  const a = link.attr;
  return {
    key: a.key,
    label: a.label,
    fieldType: (a.fieldType ?? 'text') as FieldType,
    unit: a.unit ?? '',
    groupId: a.groupId ?? '',
    order: String(a.order ?? 1),
    description: a.description ?? '',
    placeholder: a.placeholder ?? '',
    defaultValue: a.defaultValue ?? '',
    valuesText: (a.values ?? []).join(', '),
    required: Boolean(a.required),
    filterable: Boolean(a.filterable),
    comparable: Boolean(a.comparable),
    variantAxis: Boolean(a.variantAxis),
    storeVisible: a.storeVisible !== false,
    active: a.active !== false,
    categoryIds: [link.categoryId],
  };
}

export function AttributesSection({
  staffUser,
  categories,
  products,
  canManage,
  canEdit,
  canDelete,
  canManageValues,
  canToggleStatus,
  onReload,
  onNotify,
}: AttributesSectionProps) {
  const allowCreate = canManage;
  const allowEdit = canEdit ?? canManage;
  const allowDelete = canDelete ?? canManage;
  const allowValues = canManageValues ?? canManage;
  const allowToggleStatus = canToggleStatus ?? canManage;

  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');
  const [showFiltersPanel, setShowFiltersPanel] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [groupFilter, setGroupFilter] = useState('all');
  const [flagFilters, setFlagFilters] = useState({
    filterable: false,
    comparable: false,
    required: false,
    variantAxis: false,
    storeVisibleOnly: false,
  });

  // Action menu state
  const [openMenuKey, setOpenMenuKey] = useState<string | null>(null);
  const menuContainerRef = useRef<HTMLDivElement | null>(null);

  // Create / Edit modal state
  const [modalMode, setModalMode] = useState<'create' | 'edit' | null>(null);
  const [formState, setFormState] = useState<AttributeFormState>(() =>
    buildEmptyForm(categories[0]?.id ?? '', 1),
  );
  const [keyTouched, setKeyTouched] = useState(false);
  const [categorySearch, setCategorySearch] = useState('');
  const [editingAttrKey, setEditingAttrKey] = useState<string | null>(null);
  const [editingCategoryId, setEditingCategoryId] = useState<string>('');
  const [editingVersion, setEditingVersion] = useState<number>(1);
  const [submitting, setSubmitting] = useState(false);

  // Options / Values modal state
  const [valuesModalAttrKey, setValuesModalAttrKey] = useState<string | null>(null);
  const [valuesModalCategoryId, setValuesModalCategoryId] = useState<string>('');
  const [newOptionValue, setNewOptionValue] = useState('');
  const [valuesError, setValuesError] = useState<string | null>(null);
  const [valuesBusy, setValuesBusy] = useState(false);

  // Delete confirmation modal state
  const [deleteModalAttrKey, setDeleteModalAttrKey] = useState<string | null>(null);
  const [deleteModalCategoryId, setDeleteModalCategoryId] = useState<string>('');
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  // Close menus/modals on Escape and outside click
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenMenuKey(null);
      }
    };
    const onMouseDown = (e: MouseEvent) => {
      if (
        menuContainerRef.current &&
        e.target instanceof Node &&
        !menuContainerRef.current.contains(e.target)
      ) {
        setOpenMenuKey(null);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onMouseDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onMouseDown);
    };
  }, []);

  // Usage count map per (categoryId, key)
  const usageByCategoryAndKey = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of products) {
      for (const k of Object.keys(p.attributes ?? {})) {
        const composite = `${p.categoryId}::${k}`;
        map.set(composite, (map.get(composite) ?? 0) + 1);
      }
    }
    return map;
  }, [products]);

  // Aggregate unique attributes keeping full per-category links
  const allAttributes = useMemo<AggregatedAttribute[]>(() => {
    const byKey = new Map<string, AggregatedAttribute>();
    for (const cat of categories) {
      for (const attr of cat.attributes ?? []) {
        const isActive = attr.active !== false;
        const linkUsage = usageByCategoryAndKey.get(`${cat.id}::${attr.key}`) ?? 0;
        const link: AttributeCategoryLink = {
          categoryId: cat.id,
          categoryName: cat.name,
          version: cat.version ?? 1,
          attr,
          active: isActive,
          usageCount: linkUsage,
        };
        const existing = byKey.get(attr.key);
        if (!existing) {
          byKey.set(attr.key, {
            key: attr.key,
            label: attr.label,
            fieldType: (attr.fieldType ?? 'text') as FieldType,
            unit: attr.unit,
            groupId: attr.groupId,
            description: attr.description,
            placeholder: attr.placeholder,
            defaultValue: attr.defaultValue,
            order: attr.order ?? 999,
            values: [...(attr.values ?? [])],
            filterable: Boolean(attr.filterable),
            comparable: Boolean(attr.comparable),
            required: Boolean(attr.required),
            variantAxis: Boolean(attr.variantAxis),
            storeVisible: attr.storeVisible !== false,
            active: isActive,
            totalUsage: linkUsage,
            categoryLinks: [link],
          });
        } else {
          existing.categoryLinks.push(link);
          existing.totalUsage += linkUsage;
          existing.filterable = existing.filterable || Boolean(attr.filterable);
          existing.comparable = existing.comparable || Boolean(attr.comparable);
          existing.required = existing.required || Boolean(attr.required);
          existing.variantAxis = existing.variantAxis || Boolean(attr.variantAxis);
          existing.storeVisible = existing.storeVisible || attr.storeVisible !== false;
          existing.active = existing.active || isActive;
          if (!existing.unit && attr.unit) existing.unit = attr.unit;
          if (!existing.groupId && attr.groupId) existing.groupId = attr.groupId;
          if (!existing.description && attr.description) existing.description = attr.description;
          for (const val of attr.values ?? []) {
            if (!existing.values.includes(val)) existing.values.push(val);
          }
        }
      }
    }
    return Array.from(byKey.values()).sort((a, b) => a.order - b.order || a.label.localeCompare(b.label, 'fr'));
  }, [categories, usageByCategoryAndKey]);

  const availableGroups = useMemo(() => {
    const groups = new Set<string>();
    for (const a of allAttributes) {
      if (a.groupId) groups.add(a.groupId);
    }
    return Array.from(groups).sort((a, b) => a.localeCompare(b, 'fr'));
  }, [allAttributes]);

  const activeAdvancedFilterCount = useMemo(() => {
    let count = 0;
    if (statusFilter !== 'all') count += 1;
    if (groupFilter !== 'all') count += 1;
    if (flagFilters.filterable) count += 1;
    if (flagFilters.comparable) count += 1;
    if (flagFilters.required) count += 1;
    if (flagFilters.variantAxis) count += 1;
    if (flagFilters.storeVisibleOnly) count += 1;
    return count;
  }, [statusFilter, groupFilter, flagFilters]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allAttributes.filter((a) => {
      if (categoryFilter !== 'all' && !a.categoryLinks.some((l) => l.categoryId === categoryFilter)) {
        return false;
      }
      if (typeFilter !== 'all' && a.fieldType !== typeFilter) return false;
      if (statusFilter === 'active' && !a.active) return false;
      if (statusFilter === 'inactive' && a.active) return false;
      if (groupFilter !== 'all' && a.groupId !== groupFilter) return false;
      if (flagFilters.filterable && !a.filterable) return false;
      if (flagFilters.comparable && !a.comparable) return false;
      if (flagFilters.required && !a.required) return false;
      if (flagFilters.variantAxis && !a.variantAxis) return false;
      if (flagFilters.storeVisibleOnly && !a.storeVisible) return false;
      if (q) {
        const haystack = [
          a.label,
          a.key,
          a.unit ?? '',
          a.groupId ?? '',
          a.description ?? '',
          a.categoryLinks.map((l) => l.categoryName).join(' '),
          a.values.join(' '),
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [allAttributes, categoryFilter, typeFilter, statusFilter, groupFilter, flagFilters, query]);

  const editingAttr = useMemo(
    () => (editingAttrKey ? allAttributes.find((a) => a.key === editingAttrKey) ?? null : null),
    [allAttributes, editingAttrKey],
  );

  const valuesModalAttr = useMemo(
    () => (valuesModalAttrKey ? allAttributes.find((a) => a.key === valuesModalAttrKey) ?? null : null),
    [allAttributes, valuesModalAttrKey],
  );
  const valuesModalLink = useMemo(
    () =>
      valuesModalAttr?.categoryLinks.find((l) => l.categoryId === valuesModalCategoryId) ??
      valuesModalAttr?.categoryLinks[0] ??
      null,
    [valuesModalAttr, valuesModalCategoryId],
  );

  const deleteModalAttr = useMemo(
    () => (deleteModalAttrKey ? allAttributes.find((a) => a.key === deleteModalAttrKey) ?? null : null),
    [allAttributes, deleteModalAttrKey],
  );
  const deleteModalLink = useMemo(
    () =>
      deleteModalAttr?.categoryLinks.find((l) => l.categoryId === deleteModalCategoryId) ??
      deleteModalAttr?.categoryLinks[0] ??
      null,
    [deleteModalAttr, deleteModalCategoryId],
  );

  const filteredCategoriesForPicker = useMemo(() => {
    const q = categorySearch.trim().toLowerCase();
    if (!q) return categories;
    return categories.filter((c) => c.name.toLowerCase().includes(q));
  }, [categories, categorySearch]);

  function resetAllFilters() {
    setQuery('');
    setCategoryFilter('all');
    setTypeFilter('all');
    setStatusFilter('all');
    setGroupFilter('all');
    setFlagFilters({
      filterable: false,
      comparable: false,
      required: false,
      variantAxis: false,
      storeVisibleOnly: false,
    });
  }

  function openCreateModal() {
    const defaultCat = categoryFilter !== 'all' ? categoryFilter : categories[0]?.id ?? '';
    setFormState(buildEmptyForm(defaultCat, allAttributes.length + 1));
    setKeyTouched(false);
    setCategorySearch('');
    setEditingAttrKey(null);
    setEditingCategoryId('');
    setModalMode('create');
    setOpenMenuKey(null);
  }

  function openEditModal(attr: AggregatedAttribute) {
    const preferredLink =
      (categoryFilter !== 'all'
        ? attr.categoryLinks.find((l) => l.categoryId === categoryFilter)
        : undefined) ?? attr.categoryLinks[0];
    if (!preferredLink) return;
    setEditingAttrKey(attr.key);
    setEditingCategoryId(preferredLink.categoryId);
    setEditingVersion(preferredLink.version);
    setFormState(buildFormFromLink(preferredLink));
    setKeyTouched(true);
    setModalMode('edit');
    setOpenMenuKey(null);
  }

  function switchEditingCategory(nextCategoryId: string) {
    if (!editingAttr) return;
    const link = editingAttr.categoryLinks.find((l) => l.categoryId === nextCategoryId);
    if (!link) return;
    setEditingCategoryId(link.categoryId);
    setEditingVersion(link.version);
    setFormState(buildFormFromLink(link));
  }

  function openValuesModal(attr: AggregatedAttribute) {
    const preferredLink =
      (categoryFilter !== 'all'
        ? attr.categoryLinks.find((l) => l.categoryId === categoryFilter)
        : undefined) ?? attr.categoryLinks[0];
    if (!preferredLink) return;
    setValuesModalAttrKey(attr.key);
    setValuesModalCategoryId(preferredLink.categoryId);
    setNewOptionValue('');
    setValuesError(null);
    setOpenMenuKey(null);
  }

  function openDeleteModal(attr: AggregatedAttribute) {
    const preferredLink =
      (categoryFilter !== 'all'
        ? attr.categoryLinks.find((l) => l.categoryId === categoryFilter)
        : undefined) ?? attr.categoryLinks[0];
    if (!preferredLink) return;
    setDeleteModalAttrKey(attr.key);
    setDeleteModalCategoryId(preferredLink.categoryId);
    setDeleteError(null);
    setOpenMenuKey(null);
  }

  async function handleSubmitForm(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;

    const cleanLabel = formState.label.trim();
    const cleanKey = slugifyAttributeKey(formState.key);
    if (!cleanLabel || !cleanKey) {
      onNotify({ type: 'err', text: 'Renseignez un nom et un code valide.' });
      return;
    }
    const parsedOrder = Number(formState.order);
    const order = Number.isFinite(parsedOrder) ? Math.max(0, Math.round(parsedOrder)) : undefined;
    const values = supportsPredefinedValues(formState.fieldType) ? formatValuesList(formState.valuesText) : [];

    setSubmitting(true);
    try {
      if (modalMode === 'create') {
        if (formState.categoryIds.length === 0) {
          onNotify({ type: 'err', text: 'Sélectionnez au moins une catégorie.' });
          setSubmitting(false);
          return;
        }
        await apiRequest('/attributes', {
          method: 'POST',
          body: JSON.stringify({
            categoryIds: formState.categoryIds,
            attribute: {
              key: cleanKey,
              label: cleanLabel,
              fieldType: formState.fieldType,
              values,
              unit: formState.unit.trim() || undefined,
              groupId: formState.groupId.trim() || undefined,
              order,
              description: formState.description.trim() || undefined,
              placeholder: formState.placeholder.trim() || undefined,
              defaultValue: formState.defaultValue.trim() || undefined,
              required: formState.required,
              filterable: formState.filterable,
              comparable: formState.comparable,
              variantAxis: formState.variantAxis,
              storeVisible: formState.storeVisible,
              active: formState.active,
            },
          }),
        });
        await onReload();
        setModalMode(null);
        onNotify({
          type: 'ok',
          text:
            formState.categoryIds.length > 1
              ? `Attribut "${cleanLabel}" ajouté à ${formState.categoryIds.length} catégories.`
              : `Attribut "${cleanLabel}" créé avec succès.`,
        });
      } else if (modalMode === 'edit' && editingCategoryId && editingAttrKey) {
        await apiRequest(
          `/attributes/${encodeURIComponent(editingCategoryId)}/${encodeURIComponent(editingAttrKey)}`,
          {
            method: 'PATCH',
            body: JSON.stringify({
              version: editingVersion,
              label: cleanLabel,
              fieldType: formState.fieldType,
              values,
              unit: formState.unit.trim(),
              groupId: formState.groupId.trim(),
              order,
              description: formState.description.trim(),
              placeholder: formState.placeholder.trim(),
              defaultValue: formState.defaultValue.trim(),
              required: formState.required,
              filterable: formState.filterable,
              comparable: formState.comparable,
              variantAxis: formState.variantAxis,
              storeVisible: formState.storeVisible,
              active: formState.active,
            }),
          },
        );
        await onReload();
        setModalMode(null);
        onNotify({ type: 'ok', text: `Attribut "${cleanLabel}" mis à jour.` });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Opération impossible.';
      if (msg.toLowerCase().includes('modifié') || msg.toLowerCase().includes('recharger')) {
        await onReload();
      }
      onNotify({ type: 'err', text: msg });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDuplicate(attr: AggregatedAttribute) {
    const link =
      (categoryFilter !== 'all'
        ? attr.categoryLinks.find((l) => l.categoryId === categoryFilter)
        : undefined) ?? attr.categoryLinks[0];
    if (!link) return;
    setOpenMenuKey(null);
    try {
      await apiRequest(
        `/attributes/${encodeURIComponent(link.categoryId)}/${encodeURIComponent(attr.key)}/duplicate`,
        {
          method: 'POST',
          headers: { 'Idempotency-Key': `dup-${link.categoryId}-${attr.key}-${Date.now()}` },
        },
      );
      await onReload();
      onNotify({ type: 'ok', text: `Attribut "${attr.label}" dupliqué dans ${link.categoryName}.` });
    } catch (err) {
      onNotify({ type: 'err', text: err instanceof Error ? err.message : 'Duplication impossible.' });
    }
  }

  async function handleToggleActive(attr: AggregatedAttribute) {
    setOpenMenuKey(null);
    const shouldActivate = !attr.active;
    const action = shouldActivate ? 'activate' : 'deactivate';
    try {
      // Update all category links matching the target state change
      const linksToUpdate = attr.categoryLinks.filter((l) => l.active !== shouldActivate);
      const targets = linksToUpdate.length > 0 ? linksToUpdate : [attr.categoryLinks[0]];
      for (const link of targets) {
        await apiRequest(
          `/attributes/${encodeURIComponent(link.categoryId)}/${encodeURIComponent(attr.key)}/${action}`,
          { method: 'POST' },
        );
      }
      await onReload();
      onNotify({
        type: 'ok',
        text: shouldActivate
          ? `Attribut "${attr.label}" activé.`
          : `Attribut "${attr.label}" désactivé.`,
      });
    } catch (err) {
      onNotify({ type: 'err', text: err instanceof Error ? err.message : 'Changement de statut refusé.' });
    }
  }

  async function handleAddOption(e: React.FormEvent) {
    e.preventDefault();
    if (!valuesModalAttr || !valuesModalLink || valuesBusy) return;
    const trimmed = newOptionValue.trim();
    if (!trimmed) return;
    setValuesBusy(true);
    setValuesError(null);
    try {
      await apiRequest(
        `/attributes/${encodeURIComponent(valuesModalLink.categoryId)}/${encodeURIComponent(valuesModalAttr.key)}/options`,
        {
          method: 'POST',
          body: JSON.stringify({ value: trimmed }),
        },
      );
      setNewOptionValue('');
      await onReload();
      onNotify({ type: 'ok', text: `Valeur "${trimmed}" ajoutée.` });
    } catch (err) {
      setValuesError(err instanceof Error ? err.message : 'Ajout de valeur impossible.');
    } finally {
      setValuesBusy(false);
    }
  }

  async function handleRemoveOption(optionValue: string) {
    if (!valuesModalAttr || !valuesModalLink || valuesBusy) return;
    setValuesBusy(true);
    setValuesError(null);
    try {
      await apiRequest(
        `/attributes/${encodeURIComponent(valuesModalLink.categoryId)}/${encodeURIComponent(valuesModalAttr.key)}/options/${encodeURIComponent(optionValue)}`,
        { method: 'DELETE' },
      );
      await onReload();
      onNotify({ type: 'ok', text: `Valeur "${optionValue}" supprimée.` });
    } catch (err) {
      setValuesError(err instanceof Error ? err.message : 'Suppression de valeur refusée.');
    } finally {
      setValuesBusy(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteModalAttr || !deleteModalLink || deleteBusy) return;
    setDeleteBusy(true);
    setDeleteError(null);
    try {
      await apiRequest(
        `/attributes/${encodeURIComponent(deleteModalLink.categoryId)}/${encodeURIComponent(deleteModalAttr.key)}`,
        { method: 'DELETE' },
      );
      await onReload();
      setDeleteModalAttrKey(null);
      onNotify({
        type: 'ok',
        text: `Attribut "${deleteModalAttr.label}" retiré de ${deleteModalLink.categoryName}.`,
      });
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Suppression refusée.');
    } finally {
      setDeleteBusy(false);
    }
  }

  const hasAnyRowAction = allowEdit || allowValues || allowCreate || allowToggleStatus || allowDelete;

  const renderActionMenu = (attr: AggregatedAttribute) => (
    <div
      role="menu"
      className="absolute right-0 top-9 z-30 w-52 rounded-2xl border border-[#E2E8F0] bg-white p-1.5 shadow-xl"
    >
      {allowEdit && (
        <button
          type="button"
          role="menuitem"
          onClick={() => openEditModal(attr)}
          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-[#0A2540] hover:bg-slate-50"
        >
          <Edit3 className="h-3.5 w-3.5 text-slate-500" />
          Modifier l&apos;attribut
        </button>
      )}
      {allowValues && (supportsPredefinedValues(attr.fieldType) || attr.values.length > 0) && (
        <button
          type="button"
          role="menuitem"
          onClick={() => openValuesModal(attr)}
          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-[#0A2540] hover:bg-slate-50"
        >
          <ListChecks className="h-3.5 w-3.5 text-violet-600" />
          Gérer les valeurs ({attr.values.length})
        </button>
      )}
      {allowCreate && (
        <button
          type="button"
          role="menuitem"
          onClick={() => handleDuplicate(attr)}
          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-[#0A2540] hover:bg-slate-50"
        >
          <Copy className="h-3.5 w-3.5 text-slate-500" />
          Dupliquer
        </button>
      )}
      {allowToggleStatus && (
        <button
          type="button"
          role="menuitem"
          onClick={() => handleToggleActive(attr)}
          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-[#0A2540] hover:bg-slate-50"
        >
          {attr.active ? (
            <>
              <PowerOff className="h-3.5 w-3.5 text-amber-600" />
              Désactiver
            </>
          ) : (
            <>
              <Power className="h-3.5 w-3.5 text-emerald-600" />
              Activer
            </>
          )}
        </button>
      )}
      {allowDelete && (
        <>
          <div className="my-1 border-t border-slate-100" />
          <button
            type="button"
            role="menuitem"
            onClick={() => openDeleteModal(attr)}
            className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-red-600 hover:bg-red-50"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Supprimer
          </button>
        </>
      )}
    </div>
  );

  const renderBadges = (attr: AggregatedAttribute) => (
    <div className="flex flex-wrap items-center gap-1.5">
      {!attr.active && (
        <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
          Inactif
        </span>
      )}
      {attr.filterable && (
        <span className="rounded-md bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-700">
          Filtrable
        </span>
      )}
      {attr.comparable && (
        <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
          Comparable
        </span>
      )}
      {attr.required && (
        <span className="rounded-md bg-red-50 px-2 py-0.5 text-[10px] font-semibold text-red-700">
          Obligatoire
        </span>
      )}
      {attr.variantAxis && (
        <span className="rounded-md bg-purple-50 px-2 py-0.5 text-[10px] font-semibold text-purple-700">
          Variante
        </span>
      )}
      {!attr.storeVisible && (
        <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700">
          <EyeOff className="h-2.5 w-2.5" />
          Masqué
        </span>
      )}
    </div>
  );

  const activeCount = allAttributes.filter((a) => a.active).length;
  const usedCount = allAttributes.filter((a) => a.totalUsage > 0).length;
  const variantCount = allAttributes.filter((a) => a.variantAxis).length;

  return (
    <div className="space-y-5" ref={menuContainerRef}>
      {/* Header matching mockup */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#EEF4FF] text-[#3B66F5]">
            <Layers className="h-5 w-5" />
          </div>
          <div>
            <h1 className="font-display text-2xl font-bold text-[#0A2540]">
              Attributs <span className="text-[#3B66F5]">({allAttributes.length})</span>
            </h1>
            <p className="text-sm text-slate-600">
              Configurez les caractéristiques des catégories et produits ({staffUser.role}).
            </p>
          </div>
        </div>
        {allowCreate && (
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-xl bg-[#3B66F5] px-5 py-3 text-sm font-semibold text-white shadow-sm hover:bg-[#2563EB] transition-colors"
          >
            <Plus className="h-4 w-4" />
            Ajouter un attribut
          </button>
        )}
      </div>

      {/* KPI cards (Actifs count fixed to check a.active) */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="tb-dash-card p-4">
          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Total</p>
          <p className="mt-1 font-display text-2xl font-bold text-[#0A2540]">{allAttributes.length}</p>
        </div>
        <div className="tb-dash-card p-4">
          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Actifs</p>
          <p className="mt-1 font-display text-2xl font-bold text-[#16A34A]">{activeCount}</p>
        </div>
        <div className="tb-dash-card p-4">
          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Utilisés</p>
          <p className="mt-1 font-display text-2xl font-bold text-[#3B66F5]">{usedCount}</p>
        </div>
        <div className="tb-dash-card p-4">
          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Variantes</p>
          <p className="mt-1 font-display text-2xl font-bold text-[#8B5CF6]">{variantCount}</p>
        </div>
      </div>

      {/* Search & Filters matching mockup */}
      <div className="tb-dash-card p-4 space-y-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Rechercher un attribut (nom, code, catégorie, valeur)..."
            className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] py-2.5 pl-10 pr-3 text-sm text-[#0A2540] placeholder:text-slate-400 focus:border-[#3B66F5] focus:bg-white focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Filtrer par catégorie"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="min-w-[170px] flex-1 sm:flex-initial rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-[#3B66F5] focus:outline-none"
          >
            <option value="all">Toutes les catégories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filtrer par type"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="min-w-[150px] flex-1 sm:flex-initial rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-[#3B66F5] focus:outline-none"
          >
            <option value="all">Tous les types</option>
            {ATTR_TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setShowFiltersPanel((v) => !v)}
            className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors ${
              showFiltersPanel || activeAdvancedFilterCount > 0
                ? 'border-[#3B66F5] bg-[#EEF4FF] text-[#3B66F5]'
                : 'border-[#E2E8F0] bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Filtres
            {activeAdvancedFilterCount > 0 && (
              <span className="rounded-full bg-[#3B66F5] px-1.5 py-0.5 text-[10px] font-bold text-white leading-none">
                {activeAdvancedFilterCount}
              </span>
            )}
          </button>

          {(query || categoryFilter !== 'all' || typeFilter !== 'all' || activeAdvancedFilterCount > 0) && (
            <button
              type="button"
              onClick={resetAllFilters}
              className="ml-auto text-xs font-semibold text-slate-500 hover:text-[#3B66F5]"
            >
              Réinitialiser
            </button>
          )}
        </div>

        {/* Advanced filter panel */}
        {showFiltersPanel && (
          <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[10px] font-bold uppercase text-slate-500">Statut</label>
                <div className="flex gap-1.5">
                  {(
                    [
                      { id: 'all', label: 'Tous' },
                      { id: 'active', label: 'Actifs' },
                      { id: 'inactive', label: 'Inactifs' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setStatusFilter(opt.id)}
                      className={`flex-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                        statusFilter === opt.id
                          ? 'bg-[#3B66F5] text-white'
                          : 'border border-[#E2E8F0] bg-white text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[10px] font-bold uppercase text-slate-500">Groupe</label>
                <select
                  value={groupFilter}
                  onChange={(e) => setGroupFilter(e.target.value)}
                  className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs text-slate-700 focus:border-[#3B66F5] focus:outline-none"
                >
                  <option value="all">Tous les groupes</option>
                  {availableGroups.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <p className="mb-1.5 text-[10px] font-bold uppercase text-slate-500">Propriétés</p>
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    { key: 'filterable', label: 'Filtrable' },
                    { key: 'comparable', label: 'Comparable' },
                    { key: 'required', label: 'Obligatoire' },
                    { key: 'variantAxis', label: 'Axe de variante' },
                    { key: 'storeVisibleOnly', label: 'Visible boutique' },
                  ] as const
                ).map((item) => {
                  const checked = flagFilters[item.key];
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() =>
                        setFlagFilters((prev) => ({ ...prev, [item.key]: !prev[item.key] }))
                      }
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                        checked
                          ? 'border-[#3B66F5] bg-[#EEF4FF] text-[#3B66F5]'
                          : 'border-[#E2E8F0] bg-white text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {checked && <Check className="h-3 w-3" />}
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Mobile card list (matching screenshot layout) */}
      <div className="space-y-3 md:hidden">
        {filtered.map((attr) => {
          const meta = getTypeMeta(attr.fieldType);
          const categorySummary =
            attr.categoryLinks.length <= 2
              ? attr.categoryLinks.map((l) => l.categoryName).join(', ')
              : `${attr.categoryLinks[0].categoryName} +${attr.categoryLinks.length - 1}`;
          const typeLabel = attr.unit ? `${meta.label} · ${attr.unit}` : meta.label;
          return (
            <div
              key={attr.key}
              className={`tb-dash-card relative p-4 ${!attr.active ? 'opacity-75' : ''}`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 space-y-1">
                  <h3 className="text-base font-bold text-[#0A2540] truncate">{attr.label}</h3>
                  <p className="text-xs text-slate-500">
                    Code : <span className="font-mono font-medium text-slate-700">{attr.key}</span>
                  </p>
                  <p className="text-xs text-slate-600">
                    Catégorie : <span className="font-medium text-slate-800">{categorySummary}</span>
                    <span className="mx-1.5 text-slate-300">|</span>
                    Type : <span className="font-medium text-slate-800">{typeLabel}</span>
                  </p>
                  {(attr.groupId || attr.totalUsage > 0 || attr.values.length > 0) && (
                    <p className="text-[11px] text-slate-500">
                      {attr.groupId && <span>Groupe : {attr.groupId}</span>}
                      {attr.groupId && (attr.values.length > 0 || attr.totalUsage > 0) && ' · '}
                      {attr.values.length > 0 && <span>{attr.values.length} valeur(s)</span>}
                      {attr.values.length > 0 && attr.totalUsage > 0 && ' · '}
                      {attr.totalUsage > 0 && <span>{attr.totalUsage} produit(s)</span>}
                    </p>
                  )}
                  {attr.description && (
                    <p className="text-[11px] text-slate-500 line-clamp-2">{attr.description}</p>
                  )}
                </div>

                {hasAnyRowAction && (
                  <div className="relative shrink-0">
                    <button
                      type="button"
                      aria-label={`Actions pour ${attr.label}`}
                      aria-expanded={openMenuKey === `mobile:${attr.key}`}
                      onClick={() =>
                        setOpenMenuKey((prev) =>
                          prev === `mobile:${attr.key}` ? null : `mobile:${attr.key}`,
                        )
                      }
                      className="rounded-xl p-2 text-slate-500 hover:bg-slate-100 hover:text-[#0A2540]"
                    >
                      <MoreHorizontal className="h-5 w-5" />
                    </button>
                    {openMenuKey === `mobile:${attr.key}` && renderActionMenu(attr)}
                  </div>
                )}
              </div>

              <div className="mt-3">{renderBadges(attr)}</div>
            </div>
          );
        })}

        {filtered.length === 0 && (
          <div className="tb-dash-card p-8 text-center text-xs text-slate-500">
            Aucun attribut ne correspond à vos critères.
          </div>
        )}
      </div>

      {/* Desktop table view */}
      <div className="tb-dash-card hidden md:block overflow-visible">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-slate-500">
              <tr>
                <th className="px-4 py-3 font-bold">Attribut</th>
                <th className="px-4 py-3 font-bold">Code</th>
                <th className="px-4 py-3 font-bold">Type / Unité</th>
                <th className="px-4 py-3 font-bold">Catégories</th>
                <th className="px-4 py-3 font-bold">Statut</th>
                <th className="px-4 py-3 font-bold">Propriétés</th>
                <th className="px-4 py-3 font-bold text-right">Produits</th>
                <th className="px-4 py-3 font-bold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {filtered.map((attr) => {
                const meta = getTypeMeta(attr.fieldType);
                const Icon = meta.icon;
                return (
                  <tr
                    key={attr.key}
                    className={`hover:bg-[#F9FAFB] transition-colors ${!attr.active ? 'opacity-70' : ''}`}
                  >
                    <td className="px-4 py-3">
                      <div className="flex items-start gap-2.5">
                        <span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${meta.color}`}>
                          <Icon className="h-4 w-4" />
                        </span>
                        <div className="min-w-0">
                          <div className="font-semibold text-[#0A2540]">{attr.label}</div>
                          {(attr.groupId || attr.description) && (
                            <div className="text-[11px] text-slate-500 truncate max-w-[260px]">
                              {attr.groupId ? `${attr.groupId}` : ''}
                              {attr.groupId && attr.description ? ' · ' : ''}
                              {attr.description ?? ''}
                            </div>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] text-slate-600">{attr.key}</td>
                    <td className="px-4 py-3">
                      <div className="flex flex-col gap-0.5">
                        <span className={`w-fit rounded-md px-2 py-0.5 text-[10px] font-bold ${meta.color}`}>
                          {meta.label}
                          {attr.unit ? ` · ${attr.unit}` : ''}
                        </span>
                        {attr.values.length > 0 && (
                          <span className="text-[10px] text-slate-500">
                            {attr.values.length} valeur(s)
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {attr.categoryLinks.slice(0, 2).map((l) => l.categoryName).join(', ')}
                      {attr.categoryLinks.length > 2 && (
                        <span className="ml-1 text-[10px] font-semibold text-slate-400">
                          +{attr.categoryLinks.length - 2}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-bold ${
                          attr.active
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            attr.active ? 'bg-emerald-500' : 'bg-slate-400'
                          }`}
                        />
                        {attr.active ? 'Actif' : 'Inactif'}
                      </span>
                    </td>
                    <td className="px-4 py-3">{renderBadges(attr)}</td>
                    <td className="px-4 py-3 text-right font-bold tabular-nums text-[#0A2540]">
                      {attr.totalUsage}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {hasAnyRowAction ? (
                        <div className="relative inline-flex justify-end">
                          <button
                            type="button"
                            aria-label={`Actions pour ${attr.label}`}
                            aria-expanded={openMenuKey === `desktop:${attr.key}`}
                            onClick={() =>
                              setOpenMenuKey((prev) =>
                                prev === `desktop:${attr.key}` ? null : `desktop:${attr.key}`,
                              )
                            }
                            className="rounded-xl p-1.5 text-slate-500 hover:bg-slate-100 hover:text-[#0A2540]"
                          >
                            <MoreHorizontal className="h-4 w-4" />
                          </button>
                          {openMenuKey === `desktop:${attr.key}` && renderActionMenu(attr)}
                        </div>
                      ) : (
                        <span className="text-[11px] text-slate-400">Lecture seule</span>
                      )}
                    </td>
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-xs text-slate-400">
                    Aucun attribut trouvé. Ajustez vos filtres ou créez un nouvel attribut.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create / Edit Modal */}
      {modalMode && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="attr-modal-title"
        >
          <div className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#E2E8F0] px-5 py-4">
              <div>
                <h2 id="attr-modal-title" className="font-display text-lg font-bold text-[#0A2540]">
                  {modalMode === 'create' ? 'Ajouter un attribut' : `Modifier « ${formState.label || editingAttrKey} »`}
                </h2>
                <p className="text-xs text-slate-500">
                  Complétez les informations techniques, règles d&apos;affichage et catégories associées.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalMode(null)}
                className="rounded-xl p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitForm} className="overflow-y-auto px-5 py-4 space-y-5">
              {/* In Edit mode with multiple categories, let user pick which link to update */}
              {modalMode === 'edit' && editingAttr && editingAttr.categoryLinks.length > 1 && (
                <div className="rounded-xl border border-blue-100 bg-blue-50/70 p-3">
                  <label className="mb-1 block text-[10px] font-bold uppercase text-blue-700">
                    Catégorie à modifier
                  </label>
                  <select
                    value={editingCategoryId}
                    onChange={(e) => switchEditingCategory(e.target.value)}
                    className="w-full rounded-lg border border-blue-200 bg-white px-3 py-2 text-xs font-medium text-[#0A2540] focus:border-[#3B66F5] focus:outline-none"
                  >
                    {editingAttr.categoryLinks.map((l) => (
                      <option key={l.categoryId} value={l.categoryId}>
                        {l.categoryName} ({l.usageCount} produit(s))
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Identity */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] font-bold uppercase text-slate-500">
                    Nom de l&apos;attribut *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={150}
                    value={formState.label}
                    onChange={(e) => {
                      const val = e.target.value;
                      setFormState((prev) => ({
                        ...prev,
                        label: val,
                        key: modalMode === 'create' && !keyTouched ? slugifyAttributeKey(val) : prev.key,
                      }));
                    }}
                    placeholder="Ex: Mémoire RAM"
                    className="w-full rounded-xl border border-[#E2E8F0] px-3 py-2 text-sm focus:border-[#3B66F5] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold uppercase text-slate-500">
                    Code unique *
                  </label>
                  <input
                    type="text"
                    required
                    readOnly={modalMode === 'edit'}
                    maxLength={64}
                    value={formState.key}
                    onChange={(e) => {
                      setKeyTouched(true);
                      setFormState((prev) => ({
                        ...prev,
                        key: e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, '_'),
                      }));
                    }}
                    placeholder="Ex: RAM"
                    className={`w-full rounded-xl border border-[#E2E8F0] px-3 py-2 font-mono text-sm uppercase focus:border-[#3B66F5] focus:outline-none ${
                      modalMode === 'edit' ? 'bg-slate-50 text-slate-500 cursor-not-allowed' : ''
                    }`}
                  />
                </div>
              </div>

              {/* Type, unit, group, order */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="sm:col-span-2 lg:col-span-1">
                  <label className="mb-1 block text-[11px] font-bold uppercase text-slate-500">Type</label>
                  <select
                    value={formState.fieldType}
                    onChange={(e) =>
                      setFormState((prev) => ({ ...prev, fieldType: e.target.value as FieldType }))
                    }
                    className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-medium focus:border-[#3B66F5] focus:outline-none"
                  >
                    {ATTR_TYPES.map((t) => (
                      <option key={t.value} value={t.value}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-bold uppercase text-slate-500">Unité</label>
                  <input
                    type="text"
                    list="tb-attribute-units"
                    maxLength={30}
                    value={formState.unit}
                    onChange={(e) => setFormState((prev) => ({ ...prev, unit: e.target.value }))}
                    placeholder="Ex: Go, kg"
                    className="w-full rounded-xl border border-[#E2E8F0] px-3 py-2 text-xs focus:border-[#3B66F5] focus:outline-none"
                  />
                  <datalist id="tb-attribute-units">
                    {UNIT_SUGGESTIONS.map((u) => (
                      <option key={u} value={u} />
                    ))}
                  </datalist>
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-bold uppercase text-slate-500">Groupe</label>
                  <input
                    type="text"
                    list="tb-attribute-groups"
                    maxLength={60}
                    value={formState.groupId}
                    onChange={(e) => setFormState((prev) => ({ ...prev, groupId: e.target.value }))}
                    placeholder="Ex: Technique"
                    className="w-full rounded-xl border border-[#E2E8F0] px-3 py-2 text-xs focus:border-[#3B66F5] focus:outline-none"
                  />
                  <datalist id="tb-attribute-groups">
                    {availableGroups.map((g) => (
                      <option key={g} value={g} />
                    ))}
                  </datalist>
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-bold uppercase text-slate-500">Ordre</label>
                  <input
                    type="number"
                    min={0}
                    max={9999}
                    value={formState.order}
                    onChange={(e) => setFormState((prev) => ({ ...prev, order: e.target.value }))}
                    className="w-full rounded-xl border border-[#E2E8F0] px-3 py-2 text-xs focus:border-[#3B66F5] focus:outline-none"
                  />
                </div>
              </div>

              {/* Predefined values */}
              {supportsPredefinedValues(formState.fieldType) && (
                <div>
                  <label className="mb-1 block text-[11px] font-bold uppercase text-slate-500">
                    Valeurs prédéfinies (séparées par virgule ou retour à la ligne)
                  </label>
                  <textarea
                    rows={2}
                    value={formState.valuesText}
                    onChange={(e) => setFormState((prev) => ({ ...prev, valuesText: e.target.value }))}
                    placeholder="Ex: 8 Go, 16 Go, 32 Go, 64 Go"
                    className="w-full rounded-xl border border-[#E2E8F0] px-3 py-2 text-xs focus:border-[#3B66F5] focus:outline-none"
                  />
                </div>
              )}

              {/* Helper metadata */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] font-bold uppercase text-slate-500">
                    Texte indicatif (placeholder)
                  </label>
                  <input
                    type="text"
                    maxLength={160}
                    value={formState.placeholder}
                    onChange={(e) =>
                      setFormState((prev) => ({ ...prev, placeholder: e.target.value }))
                    }
                    placeholder="Ex: Saisir la capacité en Go"
                    className="w-full rounded-xl border border-[#E2E8F0] px-3 py-2 text-xs focus:border-[#3B66F5] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold uppercase text-slate-500">
                    Valeur par défaut
                  </label>
                  <input
                    type="text"
                    maxLength={200}
                    value={formState.defaultValue}
                    onChange={(e) =>
                      setFormState((prev) => ({ ...prev, defaultValue: e.target.value }))
                    }
                    placeholder="Ex: 16"
                    className="w-full rounded-xl border border-[#E2E8F0] px-3 py-2 text-xs focus:border-[#3B66F5] focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-[11px] font-bold uppercase text-slate-500">
                    Description / Aide de saisie
                  </label>
                  <textarea
                    rows={2}
                    maxLength={400}
                    value={formState.description}
                    onChange={(e) =>
                      setFormState((prev) => ({ ...prev, description: e.target.value }))
                    }
                    placeholder="Précisez comment le vendeur ou l'admin doit renseigner cet attribut."
                    className="w-full rounded-xl border border-[#E2E8F0] px-3 py-2 text-xs focus:border-[#3B66F5] focus:outline-none"
                  />
                </div>
              </div>

              {/* Multi-category picker on create */}
              {modalMode === 'create' && (
                <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="text-[11px] font-bold uppercase text-slate-600">
                      Catégories associées * ({formState.categoryIds.length})
                    </label>
                    <div className="flex items-center gap-2 text-[11px] font-semibold">
                      <button
                        type="button"
                        onClick={() =>
                          setFormState((prev) => ({
                            ...prev,
                            categoryIds: categories.map((c) => c.id),
                          }))
                        }
                        className="text-[#3B66F5] hover:underline"
                      >
                        Tout sélectionner
                      </button>
                      <button
                        type="button"
                        onClick={() => setFormState((prev) => ({ ...prev, categoryIds: [] }))}
                        className="text-slate-500 hover:underline"
                      >
                        Effacer
                      </button>
                    </div>
                  </div>
                  <input
                    type="search"
                    value={categorySearch}
                    onChange={(e) => setCategorySearch(e.target.value)}
                    placeholder="Filtrer les catégories..."
                    className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs focus:border-[#3B66F5] focus:outline-none"
                  />
                  <div className="grid max-h-40 grid-cols-1 gap-1.5 overflow-y-auto sm:grid-cols-2">
                    {filteredCategoriesForPicker.map((cat) => {
                      const selected = formState.categoryIds.includes(cat.id);
                      return (
                        <label
                          key={cat.id}
                          className={`flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs transition-colors ${
                            selected
                              ? 'border-[#3B66F5] bg-white font-semibold text-[#0A2540]'
                              : 'border-transparent hover:bg-white/70 text-slate-600'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={selected}
                            onChange={() =>
                              setFormState((prev) => ({
                                ...prev,
                                categoryIds: selected
                                  ? prev.categoryIds.filter((id) => id !== cat.id)
                                  : [...prev.categoryIds, cat.id],
                              }))
                            }
                            className="rounded border-[#CBD5E1] text-[#3B66F5]"
                          />
                          <span className="truncate">{cat.name}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Behavior toggles */}
              <div>
                <p className="mb-2 text-[11px] font-bold uppercase text-slate-500">
                  Comportement &amp; visibilité
                </p>
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                  {(
                    [
                      { key: 'required', label: 'Obligatoire', desc: 'Requis à la création produit' },
                      { key: 'filterable', label: 'Filtrable', desc: 'Affiché dans les filtres' },
                      { key: 'comparable', label: 'Comparable', desc: 'Visible au comparateur' },
                      { key: 'variantAxis', label: 'Axe de variante', desc: 'Crée des déclinaisons' },
                      { key: 'storeVisible', label: 'Visible boutique', desc: 'Affiché sur la fiche' },
                      { key: 'active', label: 'Actif', desc: 'Utilisable dans le catalogue' },
                    ] as const
                  ).map((toggle) => (
                    <label
                      key={toggle.key}
                      className={`flex cursor-pointer items-start gap-2 rounded-xl border p-2.5 transition-colors ${
                        formState[toggle.key]
                          ? 'border-[#3B66F5] bg-[#EEF4FF]/60'
                          : 'border-[#E2E8F0] bg-white'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={formState[toggle.key]}
                        onChange={(e) =>
                          setFormState((prev) => ({ ...prev, [toggle.key]: e.target.checked }))
                        }
                        className="mt-0.5 rounded border-[#CBD5E1] text-[#3B66F5]"
                      />
                      <span>
                        <span className="block text-xs font-semibold text-[#0A2540]">
                          {toggle.label}
                        </span>
                        <span className="block text-[10px] text-slate-500">{toggle.desc}</span>
                      </span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="flex justify-end gap-2 border-t border-[#E2E8F0] pt-4">
                <button
                  type="button"
                  onClick={() => setModalMode(null)}
                  className="rounded-xl border border-[#E2E8F0] px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-xl bg-[#3B66F5] px-5 py-2 text-xs font-semibold text-white hover:bg-[#2563EB] disabled:opacity-60"
                >
                  {submitting
                    ? 'Enregistrement...'
                    : modalMode === 'create'
                    ? 'Créer l\'attribut'
                    : 'Enregistrer les modifications'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Options / Values Manager Modal */}
      {valuesModalAttr && valuesModalLink && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="values-modal-title"
        >
          <div className="w-full max-w-lg rounded-2xl bg-white shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-[#E2E8F0] px-5 py-4">
              <div>
                <h2 id="values-modal-title" className="font-display text-base font-bold text-[#0A2540]">
                  Valeurs : {valuesModalAttr.label}
                </h2>
                <p className="text-xs text-slate-500">
                  Ajoutez ou retirez les options sélectionnables ({valuesModalLink.attr.values.length}).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setValuesModalAttrKey(null)}
                className="rounded-xl p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {valuesModalAttr.categoryLinks.length > 1 && (
                <div>
                  <label className="mb-1 block text-[10px] font-bold uppercase text-slate-500">
                    Catégorie
                  </label>
                  <select
                    value={valuesModalLink.categoryId}
                    onChange={(e) => {
                      setValuesModalCategoryId(e.target.value);
                      setValuesError(null);
                    }}
                    className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-medium"
                  >
                    {valuesModalAttr.categoryLinks.map((l) => (
                      <option key={l.categoryId} value={l.categoryId}>
                        {l.categoryName} ({l.attr.values.length} valeur(s))
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <form onSubmit={handleAddOption} className="flex gap-2">
                <input
                  type="text"
                  maxLength={120}
                  value={newOptionValue}
                  onChange={(e) => setNewOptionValue(e.target.value)}
                  placeholder="Nouvelle valeur (ex: 64 Go)"
                  className="flex-1 rounded-xl border border-[#E2E8F0] px-3 py-2 text-xs focus:border-[#3B66F5] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={valuesBusy || !newOptionValue.trim()}
                  className="rounded-xl bg-[#3B66F5] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2563EB] disabled:opacity-50"
                >
                  Ajouter
                </button>
              </form>

              {valuesError && (
                <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{valuesError}</span>
                </div>
              )}

              <div className="max-h-60 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-[#E2E8F0]">
                {valuesModalLink.attr.values.map((val) => (
                  <div key={val} className="flex items-center justify-between px-3.5 py-2.5 text-xs">
                    <span className="font-medium text-[#0A2540]">{val}</span>
                    <button
                      type="button"
                      disabled={valuesBusy}
                      onClick={() => handleRemoveOption(val)}
                      className="rounded-lg p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-40"
                      aria-label={`Supprimer ${val}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
                {valuesModalLink.attr.values.length === 0 && (
                  <div className="p-6 text-center text-xs text-slate-400">
                    Aucune valeur enregistrée pour cet attribut.
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteModalAttr && deleteModalLink && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-modal-title"
        >
          <div className="w-full max-w-md rounded-2xl bg-white shadow-2xl overflow-hidden">
            <div className="p-5 space-y-4">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-50 text-red-600">
                  <Trash2 className="h-5 w-5" />
                </div>
                <div>
                  <h2 id="delete-modal-title" className="font-display text-base font-bold text-[#0A2540]">
                    Supprimer « {deleteModalAttr.label} » ?
                  </h2>
                  <p className="mt-1 text-xs text-slate-600">
                    L&apos;attribut sera retiré de la catégorie{' '}
                    <span className="font-semibold text-[#0A2540]">{deleteModalLink.categoryName}</span>.
                  </p>
                </div>
              </div>

              {deleteModalAttr.categoryLinks.length > 1 && (
                <div>
                  <label className="mb-1 block text-[10px] font-bold uppercase text-slate-500">
                    Catégorie concernée
                  </label>
                  <select
                    value={deleteModalLink.categoryId}
                    onChange={(e) => {
                      setDeleteModalCategoryId(e.target.value);
                      setDeleteError(null);
                    }}
                    className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-medium"
                  >
                    {deleteModalAttr.categoryLinks.map((l) => (
                      <option key={l.categoryId} value={l.categoryId}>
                        {l.categoryName} ({l.usageCount} produit(s))
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {deleteModalLink.usageCount > 0 && (
                <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>
                    Utilisé par {deleteModalLink.usageCount} produit(s) dans cette catégorie. Préférez la
                    désactivation pour conserver l&apos;historique.
                  </span>
                </div>
              )}

              {deleteError && (
                <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{deleteError}</span>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setDeleteModalAttrKey(null)}
                  className="rounded-xl border border-[#E2E8F0] px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Annuler
                </button>
                <button
                  type="button"
                  disabled={deleteBusy}
                  onClick={handleConfirmDelete}
                  className="rounded-xl bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-60"
                >
                  {deleteBusy ? 'Suppression...' : 'Confirmer la suppression'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}