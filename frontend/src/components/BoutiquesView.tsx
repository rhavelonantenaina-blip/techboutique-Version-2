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
  FileText,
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

const SCREENS: { id: ScreenId; code: string; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'dashboard', code: 'UI-01', label: 'Tableau de bord', icon: LayoutDashboard },
  { id: 'repertoire', code: 'UI-02', label: 'Répertoire', icon: List },
  { id: 'nouvelle', code: 'UI-03', label: 'Nouvelle boutique', icon: Plus },
  { id: 'exploitants', code: 'UI-04/11', label: 'Exploitants', icon: Building2 },
  { id: 'preconditions', code: 'UI-08', label: 'Préconditions', icon: ClipboardCheck },
  { id: 'archivage', code: 'UI-14', label: 'Archivage', icon: Archive },
  { id: 'alertes', code: 'UI-12', label: 'Alertes', icon: Bell },
  { id: 'audit', code: 'UI-13', label: 'Audit', icon: ScrollText },
  { id: 'assistance', code: 'UI-15', label: 'Assistance', icon: LifeBuoy },
];

const LIFECYCLE_STYLES: Record<string, string> = {
  BROUILLON: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
  EN_CONFIGURATION: 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-200',
  ACTIVE: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-200',
  SUSPENDUE: 'bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-200',
  ARCHIVEE: 'bg-slate-200 text-slate-500 dark:bg-slate-700 dark:text-slate-400',
};
const LIFECYCLE_LABELS: Record<string, string> = {
  BROUILLON: 'Brouillon',
  EN_CONFIGURATION: 'En configuration',
  ACTIVE: 'Active',
  SUSPENDUE: 'Suspendue',
  ARCHIVEE: 'Archivée',
};

export function BoutiquesView({ staffUser: _staffUser }: BoutiquesViewProps) {
  const [screen, setScreen] = useState<ScreenId>('dashboard');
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
    try {
      const { boutique } = await apiRequest<{ boutique: Store }>(`/platform/boutiques/${selected.id}`, {
        method: 'PATCH',
        body: JSON.stringify(aboutDraft),
      });
      setSelected(boutique);
      setBoutiques((current) => current.map((entry) => entry.id === boutique.id ? boutique : entry));
      setNotice('Informations de la boutique enregistrées.');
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
    try {
      const result = await apiRequest<{ revokedSessions: number }>(
        `/platform/boutiques/${selected.id}/admins/${selectedAdminId}/credentials`,
        { method: 'PUT', body: JSON.stringify({ newEmail: newAdminEmail, newPassword: newAdminPassword }) },
      );
      setNewAdminPassword('');
      setNewAdminPasswordConfirmation('');
      setNotice(`Identifiants ADMIN mis à jour. ${result.revokedSessions} session(s) existante(s) ont été fermée(s).`);
      await openDetail(selected);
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
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <StoreIcon className="h-5 w-5 text-[#2563EB]" />
          <h2 className="font-display text-lg font-bold text-[#0A2540] dark:text-white">Superadmin · Boutiques</h2>
          <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:bg-slate-800">M01</span>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => void load()} className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800" aria-label="Actualiser"><RefreshCw className="h-4 w-4" /></button>
          <button
            type="button"
            onClick={async () => {
              try {
                const r = await apiRequest<{ count: number }>('/platform/images/regenerate', { method: 'POST' });
                setNotice(`${r.count} images régénérées (démo).`);
              } catch (err) {
                setError(err instanceof Error ? err.message : 'Impossible.');
              }
            }}
            className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300"
          >Régénérer images</button>
          <button type="button" onClick={() => setShowCreate(true)} className="inline-flex items-center gap-1 rounded-lg bg-[#2563EB] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1D4ED8]"><Plus className="h-3.5 w-3.5" />Nouvelle boutique</button>
        </div>
      </div>

      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {SCREENS.map((s) => {
          const Icon = s.icon;
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => setScreen(s.id)}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-[11px] font-semibold transition-colors ${
                screen === s.id ? 'bg-[#0A2540] text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {s.label}
            </button>
          );
        })}
      </div>

      {(error || notice) && (
        <div className={`rounded-xl px-4 py-2 text-xs font-medium ${error ? 'bg-red-50 text-red-700' : 'bg-emerald-50 text-emerald-700'}`}>{error ?? notice}</div>
      )}

      {screen === 'dashboard' && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {cards.map(([label, value]) => (
            <div key={String(label)} className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <span className="text-xs text-slate-500 dark:text-slate-400">{label}</span>
              <strong className="mt-1 block text-2xl font-bold text-[#0A2540] dark:text-white">{value}</strong>
            </div>
          ))}
        </div>
      )}

      {(screen === 'repertoire' || screen === 'dashboard') && (
        <>
          <div className="flex flex-wrap gap-2">
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Rechercher (nom, code, ville)…" className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800" />
            <select value={lifecycle} onChange={(e) => setLifecycle(e.target.value)} className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900">
              <option value="">Tous les états</option>
              {Object.keys(LIFECYCLE_LABELS).map((k) => <option key={k} value={k}>{LIFECYCLE_LABELS[k]}</option>)}
            </select>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 lg:col-span-2">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800">
                  <tr>
                    <th className="px-3 py-2 font-semibold text-slate-500">Boutique</th>
                    <th className="px-3 py-2 font-semibold text-slate-500">Code</th>
                    <th className="px-3 py-2 font-semibold text-slate-500">État</th>
                    <th className="px-3 py-2" />
                  </tr>
                </thead>
                <tbody>
                  {boutiques.map((b) => (
                    <tr key={b.id} onClick={() => void openDetail(b)} className="cursor-pointer border-t border-slate-100 transition-colors hover:bg-blue-50/60 dark:border-slate-800 dark:hover:bg-slate-800">
                      <td className="px-3 py-2"><p className="font-semibold text-[#0A2540] dark:text-slate-100">{b.name}</p><p className="text-[10px] text-slate-400">{b.city}</p></td>
                      <td className="px-3 py-2 font-mono text-[10px] text-slate-500">{b.code ?? '—'}</td>
                      <td className="px-3 py-2"><span className={`rounded px-2 py-0.5 text-[10px] font-semibold ${LIFECYCLE_STYLES[b.lifecycle ?? 'BROUILLON']}`}>{LIFECYCLE_LABELS[b.lifecycle ?? 'BROUILLON']}</span></td>
                      <td className="px-3 py-2 text-right"><span className="text-[11px] font-semibold text-[#2563EB]">Ouvrir</span></td>
                    </tr>
                  ))}
                  {boutiques.length === 0 && <tr><td colSpan={4} className="px-3 py-6 text-center text-slate-400">Aucune boutique.</td></tr>}
                </tbody>
              </table>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              {!selected ? (
                <p className="text-xs text-slate-400">Cliquez sur une boutique pour afficher et modifier ses informations, son ADMIN et son cycle de vie.</p>
              ) : (
                <div className="space-y-3">
                  <div><h3 className="font-display text-sm font-bold text-[#0A2540] dark:text-white">{selected.name}</h3><p className="text-[10px] text-slate-400">{selected.code} · {LIFECYCLE_LABELS[selected.lifecycle ?? 'BROUILLON']}</p></div>
                  <div className="space-y-2 rounded-lg border border-slate-200 p-3 dark:border-slate-700">
                    <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">Informations de la boutique</p>
                    <input value={aboutDraft.name} onChange={(e) => setAboutDraft((draft) => ({ ...draft, name: e.target.value }))} maxLength={180} placeholder="Nom de la boutique" className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800" />
                    <input value={aboutDraft.specialty} onChange={(e) => setAboutDraft((draft) => ({ ...draft, specialty: e.target.value }))} maxLength={160} placeholder="Spécialité" className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800" />
                    <textarea value={aboutDraft.description} onChange={(e) => setAboutDraft((draft) => ({ ...draft, description: e.target.value }))} maxLength={2000} rows={3} placeholder="À propos de la boutique (2000 caractères maximum)" className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800" />
                    <input value={aboutDraft.city} onChange={(e) => setAboutDraft((draft) => ({ ...draft, city: e.target.value }))} maxLength={120} placeholder="Ville" className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800" />
                    <input value={aboutDraft.address} onChange={(e) => setAboutDraft((draft) => ({ ...draft, address: e.target.value }))} maxLength={240} placeholder="Adresse" className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800" />
                    <input value={aboutDraft.phone} onChange={(e) => setAboutDraft((draft) => ({ ...draft, phone: e.target.value }))} maxLength={40} placeholder="Téléphone" className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800" />
                    <input value={aboutDraft.openingHours} onChange={(e) => setAboutDraft((draft) => ({ ...draft, openingHours: e.target.value }))} maxLength={240} placeholder="Horaires d'ouverture" className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800" />
                    <button type="button" onClick={() => void saveBoutiqueAbout()} disabled={savingAbout} className="w-full rounded-lg bg-[#2563EB] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-50">{savingAbout ? 'Enregistrement…' : 'Enregistrer les informations'}</button>
                  </div>
                  <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50/50 p-3 dark:border-amber-900 dark:bg-amber-950/20">
                    <p className="flex items-center gap-1 text-[11px] font-semibold text-amber-800 dark:text-amber-200"><UserCog className="h-3.5 w-3.5" />Modifier les identifiants ADMIN</p>
                    {boutiqueAdmins.length === 0 ? (
                      <p className="text-[11px] text-slate-500">Aucun compte ADMIN n’est rattaché à cette boutique.</p>
                    ) : (
                      <>
                        <select value={selectedAdminId} onChange={(e) => { const id = e.target.value; const admin = boutiqueAdmins.find((entry) => entry.id === id); setSelectedAdminId(id); setNewAdminEmail(admin?.email ?? ''); setNewAdminEmailConfirmation(admin?.email ?? ''); }} className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800">
                          {boutiqueAdmins.map((admin) => <option key={admin.id} value={admin.id}>{admin.name} · {admin.email}</option>)}
                        </select>
                        <input value={newAdminEmail} onChange={(e) => setNewAdminEmail(e.target.value)} type="email" autoComplete="email" maxLength={160} placeholder="Nouvel e-mail de connexion" className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800" />
                        <input value={newAdminEmailConfirmation} onChange={(e) => setNewAdminEmailConfirmation(e.target.value)} type="email" autoComplete="email" maxLength={160} placeholder="Confirmer le nouvel e-mail" className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800" />
                        <input value={newAdminPassword} onChange={(e) => setNewAdminPassword(e.target.value)} type="password" autoComplete="new-password" minLength={8} placeholder="Nouveau mot de passe" className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800" />
                        <input value={newAdminPasswordConfirmation} onChange={(e) => setNewAdminPasswordConfirmation(e.target.value)} type="password" autoComplete="new-password" minLength={8} placeholder="Confirmer le nouveau mot de passe" className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800" />
                        <button type="button" onClick={() => void updateAdminCredentials()} disabled={resettingPassword} className="w-full rounded-lg bg-amber-700 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-amber-800 disabled:opacity-50">{resettingPassword ? 'Enregistrement…' : 'Enregistrer e-mail et mot de passe'}</button>
                        <p className="text-[10px] text-slate-500">Les sessions actives de cet ADMIN seront fermées.</p>
                      </>
                    )}
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-slate-500">Motif (obligatoire)</label>
                    <textarea value={motif} onChange={(e) => setMotif(e.target.value)} rows={2} className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800" placeholder="Motif de l'opération" />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button type="button" onClick={() => void transition('activate')} className="inline-flex items-center justify-center gap-1 rounded-lg bg-emerald-600 px-2 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-700"><Rocket className="h-3.5 w-3.5" />Activer</button>
                    <button type="button" onClick={() => void transition('suspend')} className="inline-flex items-center justify-center gap-1 rounded-lg bg-red-600 px-2 py-1.5 text-[11px] font-semibold text-white hover:bg-red-700"><PauseCircle className="h-3.5 w-3.5" />Suspendre</button>
                    <button type="button" onClick={() => void transition('reactivate')} className="inline-flex items-center justify-center gap-1 rounded-lg bg-blue-600 px-2 py-1.5 text-[11px] font-semibold text-white hover:bg-blue-700"><PlayCircle className="h-3.5 w-3.5" />Réactiver</button>
                    <button type="button" onClick={() => void transition('archive')} className="inline-flex items-center justify-center gap-1 rounded-lg bg-slate-600 px-2 py-1.5 text-[11px] font-semibold text-white hover:bg-slate-700"><Archive className="h-3.5 w-3.5" />Archiver</button>
                  </div>
                  <div>
                    <p className="mb-1 flex items-center gap-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300"><ShieldCheck className="h-3.5 w-3.5" />Historique</p>
                    <div className="max-h-[140px] overflow-auto text-[10px] text-slate-500 dark:text-slate-400">
                      {history.length === 0 ? <p>Aucun événement.</p> : history.map((h) => <div key={h.id} className="border-b border-slate-100 py-1 last:border-0 dark:border-slate-800">{h.summary}</div>)}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </>
      )}

      {screen === 'nouvelle' && (
        <InfoPanel icon={Plus} title="Création guidée (UI-03)" text="Créez la boutique en brouillon et son compte ADMIN initial en une seule étape. L'administrateur se connectera avec les identifiants configurés puis gérera les comptes de ses employés." actionLabel="Ouvrir le formulaire" onAction={() => setShowCreate(true)} />
      )}

      {screen === 'exploitants' && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800"><tr><th className="px-3 py-2 font-semibold text-slate-500">Exploitant</th><th className="px-3 py-2 font-semibold text-slate-500">Code</th><th className="px-3 py-2 font-semibold text-slate-500">Statut</th></tr></thead>
            <tbody>
              {exploitants.map((e) => (
                <tr key={e.id} className="border-t border-slate-100 dark:border-slate-800"><td className="px-3 py-2 font-semibold text-[#0A2540] dark:text-slate-100">{e.name}</td><td className="px-3 py-2 font-mono text-[10px] text-slate-500">{e.code ?? '—'}</td><td className="px-3 py-2 text-slate-500">{e.status ?? '—'}</td></tr>
              ))}
              {exploitants.length === 0 && <tr><td colSpan={3} className="px-3 py-6 text-center text-slate-400">Aucun exploitant.</td></tr>}
            </tbody>
          </table>
        </div>
      )}

      {screen === 'preconditions' && (
        <InfoPanel icon={ClipboardCheck} title="Préconditions d'activation (UI-08)" text="L'activation exige conformité M02, abonnement M03 valide, Admin initial actif et configuration M07. Le paiement seul ne suffit pas ; M04 décide." />
      )}
      {screen === 'archivage' && (
        <InfoPanel icon={Archive} title="Archivage & clôture (UI-14)" text="Archivage logique sans suppression des données. ACTIVE → ARCHIVEE directe refusée : passer par une clôture contrôlée." />
      )}
      {screen === 'alertes' && (
        <InfoPanel icon={Bell} title="Alertes & demandes (UI-12)" text={`${dash?.alerts ?? 0} alerte(s) · ${dash?.pendingInvitations ?? 0} invitation(s) en attente. Les alertes proviennent des modules M02/M03/M04.`} />
      )}
      {screen === 'audit' && (
        <InfoPanel icon={ScrollText} title="Journal d'audit (UI-13)" text="Chaque création, transition, remplacement et archivage est audité (acteur, motif, cible, horodatage). Consultez l'historique par boutique." />
      )}
      {screen === 'assistance' && (
        <InfoPanel icon={LifeBuoy} title="Assistance & récupération (UI-15)" text="Les demandes de support et restaurations sont pilotées par M08. Aucun accès SQL direct depuis M01." />
      )}

      {showCreate && (
        <CreateBoutiqueModal onClose={() => setShowCreate(false)} onCreated={async () => { setShowCreate(false); setNotice('Boutique créée en brouillon avec son compte ADMIN initial. Transmettez les identifiants par un canal sécurisé.'); setScreen('repertoire'); await load(); }} />
      )}
    </div>
  );
}

function InfoPanel({ icon: Icon, title, text, actionLabel, onAction }: { icon: React.ComponentType<{ className?: string }>; title: string; text: string; actionLabel?: string; onAction?: () => void }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-center gap-2"><Icon className="h-4 w-4 text-[#2563EB]" /><h3 className="font-display text-sm font-bold text-[#0A2540] dark:text-white">{title}</h3></div>
      <p className="mt-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">{text}</p>
      {actionLabel && onAction && <button type="button" onClick={onAction} className="mt-3 rounded-lg bg-[#2563EB] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1D4ED8]">{actionLabel}</button>}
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
      <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl dark:bg-slate-900" onClick={(e) => e.stopPropagation()}>
        <h3 className="font-display text-sm font-bold text-[#0A2540] dark:text-white">Nouvelle boutique</h3>
        {error && <p className="mt-2 text-xs font-medium text-red-600">{error}</p>}
        <div className="mt-3 space-y-2">
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nom de la boutique" className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800" />
          <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="Code (optionnel, généré sinon)" className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800" />
          <input value={city} onChange={(e) => setCity(e.target.value)} placeholder="Ville" className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800" />
          <div className="border-t border-slate-200 pt-2 dark:border-slate-700">
            <p className="mb-2 text-[11px] font-semibold text-slate-600 dark:text-slate-300">Accès du compte ADMIN initial</p>
            <input value={adminName} onChange={(e) => setAdminName(e.target.value)} autoComplete="name" maxLength={120} placeholder="Nom de l’administrateur" className="mb-2 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800" />
            <input value={adminEmail} onChange={(e) => setAdminEmail(e.target.value)} type="email" autoComplete="email" maxLength={160} placeholder="E-mail de connexion" className="mb-2 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800" />
            <input value={adminPassword} onChange={(e) => setAdminPassword(e.target.value)} type="password" autoComplete="new-password" minLength={8} placeholder="Mot de passe (8 caractères minimum)" className="mb-2 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800" />
            <input value={adminPasswordConfirmation} onChange={(e) => setAdminPasswordConfirmation(e.target.value)} type="password" autoComplete="new-password" minLength={8} placeholder="Confirmer le mot de passe" className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800" />
            <p className="mt-1 text-[10px] text-slate-500">Le mot de passe doit contenir au moins 8 caractères, une lettre et un chiffre. Communiquez-le à l’ADMIN par un canal sécurisé.</p>
          </div>
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-xl px-3 py-2 text-xs font-semibold text-slate-500">Annuler</button>
          <button type="button" onClick={() => void submit()} disabled={saving} className="rounded-xl bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-50">{saving ? 'Création…' : 'Créer boutique et accès'}</button>
        </div>
      </div>
    </div>
  );
}
