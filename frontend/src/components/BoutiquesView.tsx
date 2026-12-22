import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Store as StoreIcon,
  Plus,
  RefreshCw,
  ShieldCheck,
  Archive,
  PauseCircle,
  PlayCircle,
  Rocket,
  LayoutDashboard,
  List,
  Building2,
  Bell,
  ScrollText,
  LifeBuoy,
  ClipboardCheck,
  UserCog,
  MapPin,
  Phone,
  Clock,
  Eye,
  Save,
} from 'lucide-react';
import type { PublicStaffUser, Store } from '../../../shared/types.ts';
import { apiRequest } from '../lib/api.ts';

interface BoutiquesViewProps {
  staffUser: PublicStaffUser;
}

interface Dashboard {
  total: number;
  byLifecycle: Record<string, number>;
  pendingInvitations: number;
  alerts: number;
}
interface AuditEntry {
  id: string;
  action: string;
  summary: string;
  createdAt: string;
}
interface ExploitantLite {
  id: string;
  name: string;
  code?: string;
  status?: string;
}

type ScreenId =
  | 'dashboard'
  | 'repertoire'
  | 'nouvelle'
  | 'exploitants'
  | 'alertes'
  | 'audit'
  | 'assistance'
  | 'preconditions'
  | 'archivage';

type DetailTab = 'about' | 'admin' | 'lifecycle';

const SCREENS: { id: ScreenId; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'dashboard', label: 'Tableau de bord', icon: LayoutDashboard },
  { id: 'repertoire', label: 'Répertoire', icon: List },
  { id: 'nouvelle', label: 'Nouvelle boutique', icon: Plus },
  { id: 'exploitants', label: 'Exploitants', icon: Building2 },
  { id: 'preconditions', label: 'Préconditions', icon: ClipboardCheck },
  { id: 'archivage', label: 'Archivage', icon: Archive },
  { id: 'alertes', label: 'Alertes', icon: Bell },
  { id: 'audit', label: 'Audit', icon: ScrollText },
  { id: 'assistance', label: 'Assistance', icon: LifeBuoy },
];

const LIFECYCLE_STYLES: Record<string, string> = {
  BROUILLON: 'text-slate-600 dark:text-slate-300',
  EN_CONFIGURATION: 'text-amber-700 dark:text-amber-300',
  ACTIVE: 'text-emerald-700 dark:text-emerald-300',
  SUSPENDUE: 'text-red-700 dark:text-red-300',
  ARCHIVEE: 'text-slate-500 dark:text-slate-400',
};
const LIFECYCLE_LABELS: Record<string, string> = {
  BROUILLON: 'Brouillon',
  EN_CONFIGURATION: 'En configuration',
  ACTIVE: 'Active',
  SUSPENDUE: 'Suspendue',
  ARCHIVEE: 'Archivée',
};

const INPUT_CLASS =
  'w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/15 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500';
const LABEL_CLASS = 'mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300';

export function BoutiquesView({ staffUser: _staffUser }: BoutiquesViewProps) {
  const [screen, setScreen] = useState<ScreenId>('dashboard');
  const [detailTab, setDetailTab] = useState<DetailTab>('about');
  const [dash, setDash] = useState<Dashboard | null>(null);
  const [boutiques, setBoutiques] = useState<Store[]>([]);
  const [exploitants, setExploitants] = useState<ExploitantLite[]>([]);
  const [search, setSearch] = useState('');
  const [lifecycle, setLifecycle] = useState('');
  const [selected, setSelected] = useState<Store | null>(null);
  const [history, setHistory] = useState<AuditEntry[]>([]);
  const [boutiqueAdmins, setBoutiqueAdmins] = useState<PublicStaffUser[]>([]);
  const [selectedAdminId, setSelectedAdminId] = useState('');
  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [newAdminEmailConfirmation, setNewAdminEmailConfirmation] = useState('');
  const [newAdminPassword, setNewAdminPassword] = useState('');
  const [newAdminPasswordConfirmation, setNewAdminPasswordConfirmation] = useState('');
  const [resettingPassword, setResettingPassword] = useState(false);
  const [motif, setMotif] = useState('');
  const [aboutDraft, setAboutDraft] = useState({
    name: '',
    description: '',
    specialty: '',
    city: '',
    address: '',
    phone: '',
    openingHours: '',
  });
  const [savingAbout, setSavingAbout] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);

  const load = useCallback(async () => {
    try {
      const [d, list, ex] = await Promise.all([
        apiRequest<Dashboard>('/platform/dashboard'),
        apiRequest<{ boutiques: Store[] }>(`/platform/boutiques${search ? `?search=${encodeURIComponent(search)}` : ''}${lifecycle ? `${search ? '&' : '?'}lifecycle=${lifecycle}` : ''}`),
        apiRequest<{ exploitants: ExploitantLite[] }>('/exploitants').catch(() => ({ exploitants: [] as ExploitantLite[] })),
      ]);
      setDash(d);
      setBoutiques(list.boutiques);
      setExploitants(ex.exploitants ?? []);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur de chargement.');
    }
  }, [search, lifecycle]);

  useEffect(() => {
    void load();
  }, [load]);

  const openDetail = async (b: Store) => {
    setSelected(b);
    setDetailTab('about');
    setMotif('');
    setSelectedAdminId('');
    setNewAdminEmail('');
    setNewAdminEmailConfirmation('');
    setNewAdminPassword('');
    setNewAdminPasswordConfirmation('');
    setAboutDraft({
      name: b.name ?? '',
      description: b.description ?? '',
      specialty: b.specialty ?? '',
      city: b.city ?? '',
      address: b.address ?? '',
      phone: b.phone ?? '',
      openingHours: b.openingHours ?? '',
    });
    try {
      const [res, users] = await Promise.all([
        apiRequest<{ history: AuditEntry[] }>(`/platform/boutiques/${b.id}`),
        apiRequest<{ users: PublicStaffUser[] }>('/users'),
      ]);
      setHistory(res.history ?? []);
      const admins = (users.users ?? []).filter((user) => user.role === 'ADMIN' && user.storeIds.includes(b.id));
      setBoutiqueAdmins(admins);
      setSelectedAdminId(admins[0]?.id ?? '');
      setNewAdminEmail(admins[0]?.email ?? '');
      setNewAdminEmailConfirmation(admins[0]?.email ?? '');
    } catch {
      setHistory([]);
      setBoutiqueAdmins([]);
    }
  };

  async function saveBoutiqueAbout() {
    if (!selected) return;
    setSavingAbout(true);
    setError(null);
    setNotice(null);
    try {
      const { boutique } = await apiRequest<{ boutique: Store }>(`/platform/boutiques/${selected.id}`, {
        method: 'PATCH',
        body: JSON.stringify(aboutDraft),
      });
      setSelected(boutique);
      setBoutiques((current) => current.map((entry) => entry.id === boutique.id ? boutique : entry));
      setNotice('Informations et section « À propos » enregistrées.');
      await openDetail(boutique);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Modification impossible.');
    } finally {
      setSavingAbout(false);
    }
  }

  async function transition(action: 'activate' | 'suspend' | 'reactivate' | 'archive') {
    if (!selected) return;
    if (!motif.trim()) {
      setError('Motif requis pour cette opération.');
      return;
    }
    setError(null);
    setNotice(null);
    try {
      const res = await apiRequest<{ boutique: Store }>(`/platform/boutiques/${selected.id}/transition`, {
        method: 'POST',
        body: JSON.stringify({ action, motif }),
      });
      setSelected(res.boutique);
      setMotif('');
      setNotice(`Boutique ${action === 'activate' ? 'activée' : action === 'suspend' ? 'suspendue' : action === 'reactivate' ? 'réactivée' : 'archivée'}.`);
      await load();
      await openDetail(res.boutique);
      setDetailTab('lifecycle');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Transition impossible.');
    }
  }

  async function updateAdminCredentials() {
    if (!selected || !selectedAdminId) {
      setError('Sélectionnez un ADMIN de la boutique.');
      return;
    }
    if (!newAdminEmail || newAdminEmail !== newAdminEmailConfirmation) {
      setError('Les deux adresses e-mail doivent être identiques.');
      return;
    }
    if (newAdminPassword.length < 8) {
      setError('Le nouveau mot de passe doit contenir au moins 8 caractères.');
      return;
    }
    if (newAdminPassword !== newAdminPasswordConfirmation) {
      setError('Les deux mots de passe ne correspondent pas.');
      return;
    }
    setResettingPassword(true);
    setError(null);
    setNotice(null);
    try {
      const result = await apiRequest<{ revokedSessions: number }>(
        `/platform/boutiques/${selected.id}/admins/${selectedAdminId}/credentials`,
        { method: 'PUT', body: JSON.stringify({ newEmail: newAdminEmail, newPassword: newAdminPassword }) },
      );
      setNewAdminPassword('');
      setNewAdminPasswordConfirmation('');
      setNotice(`Identifiants ADMIN mis à jour. ${result.revokedSessions} session(s) existante(s) ont été fermée(s).`);
      await openDetail(selected);
      setDetailTab('admin');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Réinitialisation impossible.');
    } finally {
      setResettingPassword(false);
    }
  }

  const cards = useMemo(
    () => [
      ['Total', dash?.total ?? 0],
      ['Actives', dash?.byLifecycle.ACTIVE ?? 0],
      ['Suspendues', dash?.byLifecycle.SUSPENDUE ?? 0],
      ['Invitations', dash?.pendingInvitations ?? 0],
    ],
    [dash],
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <StoreIcon className="h-5 w-5 text-[#2563EB]" />
          <div>
            <h2 className="font-display text-lg font-bold tracking-tight text-[#0A2540] dark:text-white">Boutiques</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">Répertoire, présentation publique, accès administrateurs et cycle de vie.</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
            aria-label="Actualiser"
          >
            <RefreshCw className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={async () => {
              try {
                const r = await apiRequest<{ count: number }>('/platform/images/regenerate', { method: 'POST' });
                setNotice(`${r.count} images régénérées.`);
              } catch (err) {
                setError(err instanceof Error ? err.message : 'Impossible.');
              }
            }}
            className="whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            Régénérer images
          </button>
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#2563EB] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8]"
          >
            <Plus className="h-3.5 w-3.5" />
            Nouvelle boutique
          </button>
        </div>
      </div>

      <div className="flex gap-1.5 overflow-x-auto border-b border-slate-200 pb-2 dark:border-slate-800">
        {SCREENS.map((s) => {
          const Icon = s.icon;
          const active = screen === s.id;
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => setScreen(s.id)}
              className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                active
                  ? 'bg-[#0A2540] text-white dark:bg-white dark:text-[#0A2540]'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {s.label}
            </button>
          );
        })}
      </div>

      {(error || notice) && (
        <div
          role={error ? 'alert' : 'status'}
          className={`rounded-lg border px-4 py-2.5 text-xs font-medium ${
            error
              ? 'border-red-200 bg-red-50 text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300'
              : 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-300'
          }`}
        >
          {error ?? notice}
        </div>
      )}

      {screen === 'dashboard' && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {cards.map(([label, value]) => (
            <div key={String(label)} className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</span>
              <strong className="mt-1.5 block text-2xl font-bold tabular-nums text-[#0A2540] dark:text-white">{value}</strong>
            </div>
          ))}
        </div>
      )}

      {(screen === 'repertoire' || screen === 'dashboard') && (
        <>
          <div className="flex flex-wrap gap-2">
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher par nom, code ou ville…"
              className="min-w-[220px] flex-1 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/15 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
            <select
              value={lifecycle}
              onChange={(e) => setLifecycle(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700 focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              <option value="">Tous les états</option>
              {Object.keys(LIFECYCLE_LABELS).map((k) => <option key={k} value={k}>{LIFECYCLE_LABELS[k]}</option>)}
            </select>
          </div>

          <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-12">
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 xl:col-span-7">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50/80 dark:border-slate-800 dark:bg-slate-800/60">
                    <tr>
                      <th className="px-4 py-2.5 font-semibold text-slate-600 dark:text-slate-300">Boutique &amp; À propos</th>
                      <th className="px-3 py-2.5 font-semibold text-slate-600 dark:text-slate-300">Code</th>
                      <th className="px-3 py-2.5 font-semibold text-slate-600 dark:text-slate-300">État</th>
                      <th className="px-4 py-2.5" />
                    </tr>
                  </thead>
                  <tbody>
                    {boutiques.map((b) => {
                      const isSelected = selected?.id === b.id;
                      const desc = b.description?.trim();
                      return (
                        <tr
                          key={b.id}
                          onClick={() => void openDetail(b)}
                          className={`cursor-pointer border-t border-slate-100 transition-colors dark:border-slate-800 ${
                            isSelected
                              ? 'bg-blue-50/80 dark:bg-blue-950/30'
                              : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                          }`}
                        >
                          <td className="max-w-[320px] px-4 py-3">
                            <p className="font-semibold text-[#0A2540] dark:text-slate-100">{b.name}</p>
                            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                              {[b.city, b.specialty].filter(Boolean).join(' · ') || 'Ville non renseignée'}
                            </p>
                            <p className={`mt-1 line-clamp-1 text-[11px] leading-snug ${desc ? 'text-slate-600 dark:text-slate-300' : 'italic text-slate-400 dark:text-slate-500'}`}>
                              {desc || 'À propos non renseigné'}
                            </p>
                          </td>
                          <td className="whitespace-nowrap px-3 py-3 font-mono text-[11px] text-slate-500 dark:text-slate-400">{b.code ?? '—'}</td>
                          <td className="whitespace-nowrap px-3 py-3">
                            <span className={`text-[11px] font-semibold ${LIFECYCLE_STYLES[b.lifecycle ?? 'BROUILLON']}`}>
                              {LIFECYCLE_LABELS[b.lifecycle ?? 'BROUILLON']}
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-right">
                            <span className="text-xs font-semibold text-[#2563EB] dark:text-blue-400">
                              {isSelected ? 'Ouverte' : 'Gérer'}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                    {boutiques.length === 0 && (
                      <tr>
                        <td colSpan={4} className="px-4 py-10 text-center text-xs text-slate-400 dark:text-slate-500">
                          Aucune boutique trouvée.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 xl:col-span-5">
              {!selected ? (
                <div className="flex min-h-[260px] flex-col items-center justify-center px-6 py-10 text-center">
                  <StoreIcon className="mb-3 h-7 w-7 text-slate-300 dark:text-slate-600" />
                  <p className="text-sm font-semibold text-[#0A2540] dark:text-slate-200">Fiche boutique</p>
                  <p className="mt-1 max-w-xs text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                    Sélectionnez une boutique dans la liste pour prévisualiser et modifier sa présentation « À propos », ses accès administrateur ou son état.
                  </p>
                </div>
              ) : (
                <div>
                  <div className="border-b border-slate-200 px-5 py-4 dark:border-slate-800">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <h3 className="font-display text-base font-bold text-[#0A2540] dark:text-white">{selected.name}</h3>
                      <span className={`text-xs font-semibold ${LIFECYCLE_STYLES[selected.lifecycle ?? 'BROUILLON']}`}>
                        {LIFECYCLE_LABELS[selected.lifecycle ?? 'BROUILLON']}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {[selected.code, selected.city].filter(Boolean).join(' · ')}
                    </p>

                    <div className="mt-4 flex gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
                      {([
                        ['about', 'À propos'],
                        ['admin', 'Compte Admin'],
                        ['lifecycle', 'Cycle & historique'],
                      ] as const).map(([id, label]) => (
                        <button
                          key={id}
                          type="button"
                          onClick={() => setDetailTab(id)}
                          className={`flex-1 whitespace-nowrap rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
                            detailTab === id
                              ? 'bg-white text-[#0A2540] shadow-sm dark:bg-slate-900 dark:text-white'
                              : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="p-5">
                    {detailTab === 'about' && (
                      <div className="space-y-5">
                        <div className="rounded-lg border border-slate-200 bg-slate-50/80 p-4 dark:border-slate-700/80 dark:bg-slate-800/50">
                          <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                            <Eye className="h-3.5 w-3.5" />
                            Aperçu public — À propos
                          </p>
                          <h4 className="mt-2 font-display text-sm font-bold text-[#0A2540] dark:text-white">
                            {aboutDraft.name.trim() || 'Nom de la boutique'}
                          </h4>
                          {aboutDraft.specialty.trim() && (
                            <p className="mt-0.5 text-xs font-medium text-[#2563EB] dark:text-blue-400">{aboutDraft.specialty}</p>
                          )}
                          <p className={`mt-2 whitespace-pre-line text-xs leading-relaxed ${aboutDraft.description.trim() ? 'text-slate-700 dark:text-slate-200' : 'italic text-slate-400 dark:text-slate-500'}`}>
                            {aboutDraft.description.trim() || 'Aucune présentation renseignée pour le moment. Les clients verront ce texte sur la page de la boutique.'}
                          </p>
                          <dl className="mt-3 grid grid-cols-1 gap-1.5 border-t border-slate-200 pt-3 text-[11px] text-slate-600 dark:border-slate-700 dark:text-slate-300">
                            <div className="flex items-center gap-2">
                              <MapPin className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                              <span>{[aboutDraft.address, aboutDraft.city].filter(Boolean).join(', ') || 'Adresse non renseignée'}</span>
                            </div>
                            <div className="flex items-center gap-2">
                              <Phone className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                              <span>{aboutDraft.phone.trim() || 'Téléphone non renseigné'}</span>
                            </div>
                            <div className="flex items-center gap-2">
                              <Clock className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                              <span>{aboutDraft.openingHours.trim() || 'Horaires non renseignés'}</span>
                            </div>
                          </dl>
                        </div>

                        <div className="space-y-3">
                          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <div>
                              <label htmlFor="sa-about-name" className={LABEL_CLASS}>Nom de la boutique</label>
                              <input
                                id="sa-about-name"
                                value={aboutDraft.name}
                                onChange={(e) => setAboutDraft((draft) => ({ ...draft, name: e.target.value }))}
                                maxLength={180}
                                className={INPUT_CLASS}
                              />
                            </div>
                            <div>
                              <label htmlFor="sa-about-specialty" className={LABEL_CLASS}>Spécialité</label>
                              <input
                                id="sa-about-specialty"
                                value={aboutDraft.specialty}
                                onChange={(e) => setAboutDraft((draft) => ({ ...draft, specialty: e.target.value }))}
                                maxLength={160}
                                placeholder="Ex. Informatique, Mode, Chaussures"
                                className={INPUT_CLASS}
                              />
                            </div>
                          </div>

                          <div>
                            <div className="mb-1 flex items-baseline justify-between gap-2">
                              <label htmlFor="sa-about-desc" className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                                À propos de la boutique
                              </label>
                              <span className="text-[11px] tabular-nums text-slate-400 dark:text-slate-500">
                                {aboutDraft.description.length}/2000
                              </span>
                            </div>
                            <textarea
                              id="sa-about-desc"
                              value={aboutDraft.description}
                              onChange={(e) => setAboutDraft((draft) => ({ ...draft, description: e.target.value }))}
                              maxLength={2000}
                              rows={5}
                              placeholder="Présentez l'activité, les produits phares, la garantie et les engagements de la boutique."
                              className={INPUT_CLASS}
                            />
                          </div>

                          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <div>
                              <label htmlFor="sa-about-city" className={LABEL_CLASS}>Ville</label>
                              <input
                                id="sa-about-city"
                                value={aboutDraft.city}
                                onChange={(e) => setAboutDraft((draft) => ({ ...draft, city: e.target.value }))}
                                maxLength={120}
                                className={INPUT_CLASS}
                              />
                            </div>
                            <div>
                              <label htmlFor="sa-about-phone" className={LABEL_CLASS}>Téléphone</label>
                              <input
                                id="sa-about-phone"
                                value={aboutDraft.phone}
                                onChange={(e) => setAboutDraft((draft) => ({ ...draft, phone: e.target.value }))}
                                maxLength={40}
                                className={INPUT_CLASS}
                              />
                            </div>
                          </div>

                          <div>
                            <label htmlFor="sa-about-address" className={LABEL_CLASS}>Adresse</label>
                            <input
                              id="sa-about-address"
                              value={aboutDraft.address}
                              onChange={(e) => setAboutDraft((draft) => ({ ...draft, address: e.target.value }))}
                              maxLength={240}
                              className={INPUT_CLASS}
                            />
                          </div>

                          <div>
                            <label htmlFor="sa-about-hours" className={LABEL_CLASS}>Horaires d&apos;ouverture</label>
                            <input
                              id="sa-about-hours"
                              value={aboutDraft.openingHours}
                              onChange={(e) => setAboutDraft((draft) => ({ ...draft, openingHours: e.target.value }))}
                              maxLength={240}
                              placeholder="Ex. Lun – Sam, 8h30 – 18h00"
                              className={INPUT_CLASS}
                            />
                          </div>

                          <button
                            type="button"
                            onClick={() => void saveBoutiqueAbout()}
                            disabled={savingAbout}
                            className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#2563EB] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8] disabled:opacity-50"
                          >
                            <Save className="h-3.5 w-3.5" />
                            {savingAbout ? 'Enregistrement…' : 'Enregistrer les informations'}
                          </button>
                        </div>
                      </div>
                    )}

                    {detailTab === 'admin' && (
                      <div className="space-y-3">
                        <div className="flex items-center gap-2 text-xs font-semibold text-[#0A2540] dark:text-white">
                          <UserCog className="h-4 w-4 text-[#2563EB]" />
                          Identifiants du compte administrateur
                        </div>
                        {boutiqueAdmins.length === 0 ? (
                          <p className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-4 text-xs text-slate-500 dark:border-slate-700 dark:bg-slate-800/50 dark:text-slate-400">
                            Aucun compte administrateur n’est rattaché à cette boutique.
                          </p>
                        ) : (
                          <>
                            <div>
                              <label htmlFor="sa-admin-select" className={LABEL_CLASS}>Administrateur concerné</label>
                              <select
                                id="sa-admin-select"
                                value={selectedAdminId}
                                onChange={(e) => {
                                  const id = e.target.value;
                                  const admin = boutiqueAdmins.find((entry) => entry.id === id);
                                  setSelectedAdminId(id);
                                  setNewAdminEmail(admin?.email ?? '');
                                  setNewAdminEmailConfirmation(admin?.email ?? '');
                                }}
                                className={INPUT_CLASS}
                              >
                                {boutiqueAdmins.map((admin) => <option key={admin.id} value={admin.id}>{admin.name} · {admin.email}</option>)}
                              </select>
                            </div>
                            <div>
                              <label htmlFor="sa-admin-email" className={LABEL_CLASS}>Nouvel e-mail de connexion</label>
                              <input id="sa-admin-email" value={newAdminEmail} onChange={(e) => setNewAdminEmail(e.target.value)} type="email" autoComplete="email" maxLength={160} className={INPUT_CLASS} />
                            </div>
                            <div>
                              <label htmlFor="sa-admin-email-confirm" className={LABEL_CLASS}>Confirmer le nouvel e-mail</label>
                              <input id="sa-admin-email-confirm" value={newAdminEmailConfirmation} onChange={(e) => setNewAdminEmailConfirmation(e.target.value)} type="email" autoComplete="email" maxLength={160} className={INPUT_CLASS} />
                            </div>
                            <div>
                              <label htmlFor="sa-admin-pass" className={LABEL_CLASS}>Nouveau mot de passe</label>
                              <input id="sa-admin-pass" value={newAdminPassword} onChange={(e) => setNewAdminPassword(e.target.value)} type="password" autoComplete="new-password" minLength={8} placeholder="8 caractères minimum" className={INPUT_CLASS} />
                            </div>
                            <div>
                              <label htmlFor="sa-admin-pass-confirm" className={LABEL_CLASS}>Confirmer le nouveau mot de passe</label>
                              <input id="sa-admin-pass-confirm" value={newAdminPasswordConfirmation} onChange={(e) => setNewAdminPasswordConfirmation(e.target.value)} type="password" autoComplete="new-password" minLength={8} className={INPUT_CLASS} />
                            </div>
                            <button
                              type="button"
                              onClick={() => void updateAdminCredentials()}
                              disabled={resettingPassword}
                              className="w-full rounded-lg bg-[#0A2540] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-50 dark:bg-[#2563EB] dark:hover:bg-[#1D4ED8]"
                            >
                              {resettingPassword ? 'Enregistrement…' : 'Mettre à jour les identifiants'}
                            </button>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              Les sessions actives de cet administrateur seront fermées après la modification.
                            </p>
                          </>
                        )}
                      </div>
                    )}

                    {detailTab === 'lifecycle' && (
                      <div className="space-y-4">
                        <div>
                          <label htmlFor="sa-motif" className={LABEL_CLASS}>Motif de l&apos;opération (obligatoire)</label>
                          <textarea
                            id="sa-motif"
                            value={motif}
                            onChange={(e) => setMotif(e.target.value)}
                            rows={2}
                            className={INPUT_CLASS}
                            placeholder="Expliquez la raison du changement d'état"
                          />
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <button type="button" onClick={() => void transition('activate')} className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-700"><Rocket className="h-3.5 w-3.5" />Activer</button>
                          <button type="button" onClick={() => void transition('suspend')} className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-red-600 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-red-700"><PauseCircle className="h-3.5 w-3.5" />Suspendre</button>
                          <button type="button" onClick={() => void transition('reactivate')} className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#2563EB] px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8]"><PlayCircle className="h-3.5 w-3.5" />Réactiver</button>
                          <button type="button" onClick={() => void transition('archive')} className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-600 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-700"><Archive className="h-3.5 w-3.5" />Archiver</button>
                        </div>
                        <div className="border-t border-slate-200 pt-4 dark:border-slate-800">
                          <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
                            <ShieldCheck className="h-4 w-4 text-[#2563EB]" />
                            Historique d&apos;audit
                          </p>
                          <div className="max-h-[220px] space-y-1.5 overflow-auto text-xs text-slate-600 dark:text-slate-300">
                            {history.length === 0 ? (
                              <p className="text-slate-400 dark:text-slate-500">Aucun événement enregistré.</p>
                            ) : (
                              history.map((h) => (
                                <div key={h.id} className="border-b border-slate-100 pb-2 last:border-0 dark:border-slate-800">
                                  {h.summary}
                                </div>
                              ))
                            )}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </>
      )}

      {screen === 'nouvelle' && (
        <InfoPanel
          icon={Plus}
          title="Création guidée d'une boutique"
          text="Créez la boutique en brouillon et son compte administrateur initial en une seule étape. L'administrateur se connectera avec les identifiants configurés puis gérera sa présentation publique et son équipe."
          actionLabel="Ouvrir le formulaire"
          onAction={() => setShowCreate(true)}
        />
      )}

      {screen === 'exploitants' && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-800/60">
              <tr>
                <th className="px-4 py-2.5 font-semibold text-slate-600 dark:text-slate-300">Exploitant</th>
                <th className="px-4 py-2.5 font-semibold text-slate-600 dark:text-slate-300">Code</th>
                <th className="px-4 py-2.5 font-semibold text-slate-600 dark:text-slate-300">Statut</th>
              </tr>
            </thead>
            <tbody>
              {exploitants.map((e) => (
                <tr key={e.id} className="border-t border-slate-100 dark:border-slate-800">
                  <td className="px-4 py-2.5 font-semibold text-[#0A2540] dark:text-slate-100">{e.name}</td>
                  <td className="px-4 py-2.5 font-mono text-[11px] text-slate-500">{e.code ?? '—'}</td>
                  <td className="px-4 py-2.5 text-slate-500">{e.status ?? '—'}</td>
                </tr>
              ))}
              {exploitants.length === 0 && (
                <tr><td colSpan={3} className="px-4 py-8 text-center text-slate-400">Aucun exploitant enregistré.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {screen === 'preconditions' && (
        <InfoPanel
          icon={ClipboardCheck}
          title="Préconditions d'activation"
          text="L'activation requiert un dossier conforme, un abonnement valide, un administrateur actif et une configuration boutique complète avant la mise en ligne publique."
        />
      )}
      {screen === 'archivage' && (
        <InfoPanel
          icon={Archive}
          title="Archivage et clôture"
          text="L'archivage est logique et conserve l'ensemble de l'historique sans suppression de données. Une boutique active passe d'abord par une clôture contrôlée avant archivage."
        />
      )}
      {screen === 'alertes' && (
        <InfoPanel
          icon={Bell}
          title="Alertes et demandes"
          text={`${dash?.alerts ?? 0} alerte(s) · ${dash?.pendingInvitations ?? 0} invitation(s) en attente de validation.`}
        />
      )}
      {screen === 'audit' && (
        <InfoPanel
          icon={ScrollText}
          title="Journal d'audit"
          text="Chaque création, modification de présentation, changement d'état et archivage est tracé avec l'auteur, le motif et l'horodatage. Ouvrez une boutique pour consulter son historique."
        />
      )}
      {screen === 'assistance' && (
        <InfoPanel
          icon={LifeBuoy}
          title="Assistance et récupération"
          text="Les demandes de support et restaurations de boutique sont suivies depuis le module d'exploitation dédié avec traçabilité complète."
        />
      )}

      {showCreate && (
        <CreateBoutiqueModal
          onClose={() => setShowCreate(false)}
          onCreated={async () => {
            setShowCreate(false);
            setNotice('Boutique créée en brouillon avec son compte ADMIN initial. Transmettez les identifiants par un canal sécurisé.');
            setScreen('repertoire');
            await load();
          }}
        />
      )}
    </div>
  );
}

function InfoPanel({ icon: Icon, title, text, actionLabel, onAction }: { icon: React.ComponentType<{ className?: string }>; title: string; text: string; actionLabel?: string; onAction?: () => void }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-center gap-2.5">
        <Icon className="h-4 w-4 text-[#2563EB]" />
        <h3 className="font-display text-sm font-bold text-[#0A2540] dark:text-white">{title}</h3>
      </div>
      <p className="mt-2 max-w-2xl text-xs leading-relaxed text-slate-600 dark:text-slate-300">{text}</p>
      {actionLabel && onAction && (
        <button type="button" onClick={onAction} className="mt-4 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8]">
          {actionLabel}
        </button>
      )}
    </div>
  );
}

function CreateBoutiqueModal({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [city, setCity] = useState('');
  const [adminName, setAdminName] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [adminPasswordConfirmation, setAdminPasswordConfirmation] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit() {
    if (!name.trim()) { setError('Nom requis.'); return; }
    if (!adminName.trim() || !adminEmail.trim() || !adminPassword) {
      setError('Le nom, l’e-mail et le mot de passe de l’ADMIN initial sont requis.');
      return;
    }
    if (adminPassword !== adminPasswordConfirmation) {
      setError('Les deux mots de passe ne correspondent pas.');
      return;
    }
    setError(null);
    setSaving(true);
    try {
      await apiRequest('/platform/boutiques', {
        method: 'POST',
        body: JSON.stringify({
          name,
          code: code || undefined,
          city: city || undefined,
          adminName,
          adminEmail,
          adminPassword,
        }),
      });
      onCreated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Création impossible.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900" onClick={(e) => e.stopPropagation()}>
        <h3 className="font-display text-base font-bold text-[#0A2540] dark:text-white">Nouvelle boutique</h3>
        {error && <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-xs font-medium text-red-700 dark:bg-red-950/40 dark:text-red-300">{error}</p>}
        <div className="mt-4 space-y-3">
          <div>
            <label htmlFor="cb-name" className={LABEL_CLASS}>Nom de la boutique</label>
            <input id="cb-name" value={name} onChange={(e) => setName(e.target.value)} className={INPUT_CLASS} />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="cb-code" className={LABEL_CLASS}>Code (optionnel)</label>
              <input id="cb-code" value={code} onChange={(e) => setCode(e.target.value)} placeholder="Généré automatiquement" className={INPUT_CLASS} />
            </div>
            <div>
              <label htmlFor="cb-city" className={LABEL_CLASS}>Ville</label>
              <input id="cb-city" value={city} onChange={(e) => setCity(e.target.value)} className={INPUT_CLASS} />
            </div>
          </div>
          <div className="space-y-3 border-t border-slate-200 pt-3 dark:border-slate-800">
            <p className="text-xs font-semibold text-[#0A2540] dark:text-slate-200">Accès du compte administrateur initial</p>
            <div>
              <label htmlFor="cb-admin-name" className={LABEL_CLASS}>Nom de l&apos;administrateur</label>
              <input id="cb-admin-name" value={adminName} onChange={(e) => setAdminName(e.target.value)} autoComplete="name" maxLength={120} className={INPUT_CLASS} />
            </div>
            <div>
              <label htmlFor="cb-admin-email" className={LABEL_CLASS}>E-mail de connexion</label>
              <input id="cb-admin-email" value={adminEmail} onChange={(e) => setAdminEmail(e.target.value)} type="email" autoComplete="email" maxLength={160} className={INPUT_CLASS} />
            </div>
            <div>
              <label htmlFor="cb-admin-pass" className={LABEL_CLASS}>Mot de passe (8 caractères minimum)</label>
              <input id="cb-admin-pass" value={adminPassword} onChange={(e) => setAdminPassword(e.target.value)} type="password" autoComplete="new-password" minLength={8} className={INPUT_CLASS} />
            </div>
            <div>
              <label htmlFor="cb-admin-pass-confirm" className={LABEL_CLASS}>Confirmer le mot de passe</label>
              <input id="cb-admin-pass-confirm" value={adminPasswordConfirmation} onChange={(e) => setAdminPasswordConfirmation(e.target.value)} type="password" autoComplete="new-password" minLength={8} className={INPUT_CLASS} />
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Le mot de passe doit contenir au moins 8 caractères, une lettre et un chiffre.
            </p>
          </div>
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-lg px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800">Annuler</button>
          <button type="button" onClick={() => void submit()} disabled={saving} className="rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8] disabled:opacity-50">{saving ? 'Création…' : 'Créer boutique et accès'}</button>
        </div>
      </div>
    </div>
  );
}
