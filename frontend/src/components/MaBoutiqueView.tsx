import React, { useCallback, useEffect, useState } from 'react';
import {
  Store as StoreIcon,
  Save,
  Plus,
  Trash2,
  CreditCard,
  Eye,
  MapPin,
  Phone,
  Clock,
  Building2,
} from 'lucide-react';
import type { PublicStaffUser, Store, PaymentDestination } from '../../../shared/types.ts';
import { apiRequest } from '../lib/api';

interface MaBoutiqueViewProps {
  staffUser: PublicStaffUser;
}

const INPUT_CLASS =
  'w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/15 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500';
const LABEL_CLASS = 'mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300';

export function MaBoutiqueView({ staffUser }: MaBoutiqueViewProps) {
  const storeId = staffUser.storeIds[0] ?? '';
  const [store, setStore] = useState<Store | null>(null);
  const [methods, setMethods] = useState<PaymentDestination[]>([]);
  const [name, setName] = useState('');
  const [specialty, setSpecialty] = useState('');
  const [city, setCity] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [openingHours, setOpeningHours] = useState('');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [mMethod, setMMethod] = useState('mobile_money');
  const [mLabel, setMLabel] = useState('Mvola');
  const [mAccount, setMAccount] = useState('');
  const [mHolder, setMHolder] = useState('');

  const load = useCallback(async () => {
    if (!storeId) {
      setError('Aucune boutique associée à ce compte.');
      return;
    }
    try {
      const res = await apiRequest<{ store: Store; methods: PaymentDestination[] }>(`/boutiques/${storeId}/info`);
      setStore(res.store);
      setName(res.store.name ?? '');
      setSpecialty(res.store.specialty ?? '');
      setCity(res.store.city ?? '');
      setPhone(res.store.phone ?? '');
      setAddress(res.store.address ?? '');
      setOpeningHours(res.store.openingHours ?? '');
      setDescription(res.store.description ?? '');
      setMethods(res.methods);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur de chargement.');
    }
  }, [storeId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function saveInfo() {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await apiRequest(`/boutiques/${storeId}/info`, {
        method: 'PATCH',
        body: JSON.stringify({
          name,
          specialty,
          city,
          phone,
          address,
          openingHours,
          description,
        }),
      });
      setNotice('Informations et présentation « À propos » enregistrées.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Enregistrement impossible.');
    } finally {
      setSaving(false);
    }
  }

  async function addMethod() {
    if (!mAccount.trim()) {
      setError('Numéro ou compte requis.');
      return;
    }
    setError(null);
    setNotice(null);
    try {
      await apiRequest(`/boutiques/${storeId}/payment-methods`, {
        method: 'POST',
        body: JSON.stringify({
          method: mMethod,
          label: mLabel,
          accountIdentifier: mAccount,
          accountHolderName: mHolder,
        }),
      });
      setMAccount('');
      setMHolder('');
      setNotice('Moyen de paiement enregistré.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ajout impossible.');
    }
  }

  async function removeMethod(method: string) {
    setError(null);
    setNotice(null);
    try {
      await apiRequest(`/boutiques/${storeId}/payment-methods/${method}`, { method: 'DELETE' });
      setNotice('Moyen de paiement supprimé.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Suppression impossible.');
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-2.5">
        <StoreIcon className="h-5 w-5 text-[#2563EB]" />
        <div>
          <h2 className="font-display text-lg font-bold tracking-tight text-[#0A2540] dark:text-white">Ma boutique</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Renseignez les informations affichées publiquement dans votre annuaire et sur votre vitrine.
          </p>
        </div>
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

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 lg:col-span-7">
          <h3 className="mb-4 font-display text-sm font-bold text-[#0A2540] dark:text-white">Identité &amp; À propos</h3>
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div>
              <label htmlFor="mb-name" className={LABEL_CLASS}>Nom de la boutique</label>
              <input id="mb-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={180} className={INPUT_CLASS} />
            </div>
            <div>
              <label htmlFor="mb-specialty" className={LABEL_CLASS}>Spécialité</label>
              <input
                id="mb-specialty"
                value={specialty}
                onChange={(e) => setSpecialty(e.target.value)}
                maxLength={160}
                placeholder="Ex. Informatique, Mode urbaine, Audio"
                className={INPUT_CLASS}
              />
            </div>
            <div>
              <label htmlFor="mb-city" className={LABEL_CLASS}>Ville</label>
              <input id="mb-city" value={city} onChange={(e) => setCity(e.target.value)} maxLength={120} className={INPUT_CLASS} />
            </div>
            <div>
              <label htmlFor="mb-phone" className={LABEL_CLASS}>Téléphone</label>
              <input id="mb-phone" value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={40} placeholder="+261 ..." className={INPUT_CLASS} />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="mb-address" className={LABEL_CLASS}>Adresse complète</label>
              <input id="mb-address" value={address} onChange={(e) => setAddress(e.target.value)} maxLength={240} className={INPUT_CLASS} />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="mb-hours" className={LABEL_CLASS}>Horaires d&apos;ouverture</label>
              <input
                id="mb-hours"
                value={openingHours}
                onChange={(e) => setOpeningHours(e.target.value)}
                maxLength={240}
                placeholder="Ex. Lun – Sam, 8h30 – 18h00"
                className={INPUT_CLASS}
              />
            </div>
            <div className="sm:col-span-2">
              <div className="mb-1 flex items-baseline justify-between gap-2">
                <label htmlFor="mb-description" className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  À propos de la boutique
                </label>
                <span className="text-[11px] tabular-nums text-slate-400 dark:text-slate-500">{description.length}/2000</span>
              </div>
              <textarea
                id="mb-description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                maxLength={2000}
                rows={5}
                placeholder="Décrivez votre savoir-faire, vos produits phares, votre service client et vos engagements livraison/garantie."
                className={INPUT_CLASS}
              />
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                Ce texte est visible dans l&apos;annuaire des boutiques et en bas de votre vitrine.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void saveInfo()}
            disabled={saving}
            className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8] disabled:opacity-50"
          >
            <Save className="h-3.5 w-3.5" />
            {saving ? 'Enregistrement…' : 'Enregistrer les informations'}
          </button>
        </div>

        <aside className="rounded-xl border border-slate-200 bg-slate-50/70 p-5 dark:border-slate-800 dark:bg-slate-900/70 lg:col-span-5">
          <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            <Eye className="h-3.5 w-3.5" />
            Aperçu public — À propos
          </p>
          <div className="mt-3 rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <h4 className="font-display text-base font-bold text-[#0A2540] dark:text-white">
              À propos de {name.trim() || store?.name || 'votre boutique'}
            </h4>
            {specialty.trim() && (
              <p className="mt-1 text-xs font-medium text-[#2563EB] dark:text-blue-400">{specialty}</p>
            )}
            <p className={`mt-3 whitespace-pre-line text-xs leading-relaxed ${description.trim() ? 'text-slate-700 dark:text-slate-200' : 'italic text-slate-400 dark:text-slate-500'}`}>
              {description.trim() || 'Ajoutez une présentation claire pour rassurer vos clients avant leur commande.'}
            </p>
            <dl className="mt-4 space-y-2 border-t border-slate-100 pt-3 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-300">
              <div className="flex items-start gap-2">
                <Building2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                <div>
                  <dt className="text-[11px] font-medium text-slate-400 dark:text-slate-500">Ville</dt>
                  <dd>{city.trim() || 'Non renseignée'}</dd>
                </div>
              </div>
              <div className="flex items-start gap-2">
                <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                <div>
                  <dt className="text-[11px] font-medium text-slate-400 dark:text-slate-500">Adresse</dt>
                  <dd>{address.trim() || 'Non renseignée'}</dd>
                </div>
              </div>
              <div className="flex items-start gap-2">
                <Phone className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                <div>
                  <dt className="text-[11px] font-medium text-slate-400 dark:text-slate-500">Téléphone</dt>
                  <dd>{phone.trim() || 'Non renseigné'}</dd>
                </div>
              </div>
              <div className="flex items-start gap-2">
                <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                <div>
                  <dt className="text-[11px] font-medium text-slate-400 dark:text-slate-500">Horaires</dt>
                  <dd>{openingHours.trim() || 'Non renseignés'}</dd>
                </div>
              </div>
            </dl>
          </div>
        </aside>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h3 className="mb-3 flex items-center gap-2 font-display text-sm font-bold text-[#0A2540] dark:text-white">
          <CreditCard className="h-4 w-4 text-[#2563EB]" />
          Moyens de paiement
        </h3>
        <div className="space-y-2">
          {methods.length === 0 ? (
            <p className="text-xs text-slate-400 dark:text-slate-500">Aucun moyen de paiement configuré.</p>
          ) : (
            methods.map((m) => (
              <div key={m.id} className="flex items-center justify-between rounded-lg border border-slate-200 px-3.5 py-2.5 text-xs dark:border-slate-700">
                <div>
                  <p className="font-semibold text-[#0A2540] dark:text-slate-100">{m.label} · {m.method}</p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {m.accountIdentifier}{m.accountHolderName ? ` — ${m.accountHolderName}` : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void removeMethod(m.method)}
                  aria-label={`Supprimer ${m.label}`}
                  className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/30 dark:hover:text-red-400"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))
          )}
        </div>
        <div className="mt-4 grid grid-cols-1 gap-3 border-t border-slate-100 pt-4 sm:grid-cols-2 dark:border-slate-800">
          <div>
            <label htmlFor="mb-pay-method" className={LABEL_CLASS}>Type</label>
            <select id="mb-pay-method" value={mMethod} onChange={(e) => setMMethod(e.target.value)} className={INPUT_CLASS}>
              <option value="mobile_money">Mobile Money</option>
              <option value="card">Carte</option>
              <option value="cash">Espèces</option>
              <option value="credit">Crédit</option>
            </select>
          </div>
          <div>
            <label htmlFor="mb-pay-label" className={LABEL_CLASS}>Libellé</label>
            <input id="mb-pay-label" value={mLabel} onChange={(e) => setMLabel(e.target.value)} placeholder="Mvola, Orange Money…" className={INPUT_CLASS} />
          </div>
          <div>
            <label htmlFor="mb-pay-account" className={LABEL_CLASS}>Numéro / compte</label>
            <input id="mb-pay-account" value={mAccount} onChange={(e) => setMAccount(e.target.value)} className={INPUT_CLASS} />
          </div>
          <div>
            <label htmlFor="mb-pay-holder" className={LABEL_CLASS}>Titulaire (optionnel)</label>
            <input id="mb-pay-holder" value={mHolder} onChange={(e) => setMHolder(e.target.value)} className={INPUT_CLASS} />
          </div>
        </div>
        <button
          type="button"
          onClick={() => void addMethod()}
          className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-[#0A2540] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 dark:bg-[#2563EB] dark:hover:bg-[#1D4ED8]"
        >
          <Plus className="h-3.5 w-3.5" />
          Ajouter le moyen
        </button>
      </div>
    </div>
  );
}