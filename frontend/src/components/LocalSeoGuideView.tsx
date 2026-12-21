import React, { useMemo } from 'react';
import { ArrowRight, BookOpen, CheckCircle2, Clock, MapPin, Package, ShieldCheck, Store as StoreIcon, Truck } from 'lucide-react';
import { formatAriary, searchCatalog } from '../../../shared/rules.ts';
import type { CatalogSnapshot } from '../../../shared/types.ts';
import { buildSearchUrl } from '../lib/router.ts';

interface LocalSeoGuideViewProps {
  snapshot: CatalogSnapshot;
  mode: 'guides' | 'local_city';
  citySlug?: string;
  onNavigate: (url: string) => void;
}

const BUYING_GUIDES = [
  {
    id: 'guide-laptop',
    title: 'Comment choisir un ordinateur portable professionnel à Antananarivo en 2026',
    summary:
      'Processeur, autonomie, clavier AZERTY, garantie atelier locale et facturation TVA pour PME, développeurs et étudiants.',
    categorySlug: 'ordinateurs-portables',
    points: [
      'Privilégier 16 Go RAM et un SSD NVMe 512 Go minimum pour la pérennité.',
      'Vérifier la disponibilité de pièces et de l’atelier SAV à Antananarivo (Ankorondrano / Analakely).',
      'Comparer le tarif unitaire vs les remises par lot dès 5 postes sur l’espace B2B.',
    ],
  },
  {
    id: 'guide-wifi',
    title: 'Déployer un réseau Wi-Fi 6E et Fibre stable pour PME & campus',
    summary:
      'Routeurs bi-bande/tri-bande, switches PoE+ et onduleurs adaptés aux coupures réseau et aux multi-sites à Madagascar.',
    categorySlug: 'reseau-securite',
    points: [
      'Associer chaque routeur principal à un onduleur line-interactive pour éviter les microcoupures.',
      'Séparer le réseau invité et le réseau interne via VLAN administrable.',
      'Prévoir un délai d’expédition 24h via InfoConnect Tana ou demande de devis groupé.',
    ],
  },
  {
    id: 'guide-shoes',
    title: 'Bien choisir sa pointure et entretenir ses sneakers en climat tropical',
    summary:
      'Guide complet des pointures EU (38 à 45), matières respirantes et protections cuir pour l’usage urbain.',
    categorySlug: 'chaussures-baskets',
    points: [
      'Mesurer son pied en fin de journée et prévoir 0,5 cm d’aisance.',
      'Sélectionner explicitement couleur et pointure sur la fiche produit avant validation panier.',
      'Profiter de l’échange pointure sous 14 jours auprès d’Urban Shoes Analakely.',
    ],
  },
  {
    id: 'guide-digital',
    title: 'Apprendre efficacement avec les ebooks et formations vidéo locales',
    summary:
      'Accès instantané dans votre Bibliothèque Numérique après confirmation Mobile Money ou carte bancaire.',
    categorySlug: 'ebooks-formations-digitales',
    points: [
      'Téléchargement nominatif immédiat et suivi de progression module par module.',
      'Reprise exacte de lecture vidéo enregistrée sur votre compte client.',
      'Aucun frais de livraison et disponibilité immédiate partout à Madagascar.',
    ],
  },
];

export const LocalSeoGuideView: React.FC<LocalSeoGuideViewProps> = ({
  snapshot,
  mode,
  citySlug,
  onNavigate,
}) => {
  const normalizedCity = useMemo(() => {
    const clean = (citySlug || 'antananarivo').toLowerCase();
    if (clean.includes('fianar')) return 'Fianarantsoa';
    if (clean.includes('ligne') || clean.includes('online')) return 'En ligne';
    return 'Antananarivo';
  }, [citySlug]);

  const localStores = useMemo(
    () => snapshot.stores.filter((s) => s.city.toLowerCase().includes(normalizedCity.toLowerCase())),
    [snapshot.stores, normalizedCity],
  );

  const localProducts = useMemo(
    () => searchCatalog(snapshot, { city: normalizedCity, pageSize: 12 }).items,
    [snapshot, normalizedCity],
  );

  if (mode === 'guides') {
    return (
      <div className="w-full px-4 py-8 sm:px-6 lg:px-12 space-y-8">
        <div className="rounded-2xl bg-[#061A2C] p-8 text-white">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#FACC15]">
            <BookOpen className="h-4 w-4" />
            Guides d’achat TechBoutique Madagascar
          </span>
          <h1 className="mt-2 font-display text-3xl font-bold">
            Conseils techniques, comparatifs &amp; fiches locales
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-[#DBEAFE]">
            Préparez vos achats particuliers ou professionnels grâce à nos guides pratiques reliés directement au stock
            vérifié de nos six boutiques.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          {BUYING_GUIDES.map((guide) => (
            <article key={guide.id} className="tb-card flex flex-col justify-between p-6">
              <div>
                <h2 className="font-display text-lg font-bold text-[#0A2540]">{guide.title}</h2>
                <p className="mt-2 text-sm text-slate-600">{guide.summary}</p>
                <ul className="mt-4 space-y-2 text-xs text-slate-600">
                  {guide.points.map((pt) => (
                    <li key={pt} className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#16A34A]" />
                      <span>{pt}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[#E2E8F0] pt-4">
                <button
                  type="button"
                  onClick={() => onNavigate(buildSearchUrl({ categorySlug: guide.categorySlug }))}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2563EB] hover:underline"
                >
                  Explorer les produits associés
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('/b2b')}
                  className="text-xs font-semibold text-[#6D28D9] hover:underline"
                >
                  Demander un devis pro →
                </button>
              </div>
            </article>
          ))}
        </div>

        <div className="tb-card flex flex-wrap items-center justify-between gap-4 bg-[#EFF6FF] p-6">
          <div>
            <h2 className="font-display text-base font-bold text-[#0A2540]">
              Achat local &amp; Click &amp; Collect par ville
            </h2>
            <p className="text-xs text-slate-600">
              Consultez directement les stocks physiques disponibles près de chez vous.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onNavigate('/acheter-a/antananarivo')}
              className="tb-active-btn rounded-xl px-4 py-2 text-xs font-semibold"
            >
              Acheter à Antananarivo
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/acheter-a/fianarantsoa')}
              className="rounded-xl border border-[#2563EB] bg-white px-4 py-2 text-xs font-semibold text-[#2563EB] hover:bg-white/80"
            >
              Acheter à Fianarantsoa
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full px-4 py-8 sm:px-6 lg:px-12 space-y-8">
      <div className="rounded-2xl bg-gradient-to-r from-[#061A2C] to-[#2563EB] p-8 text-white">
        <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#FACC15]">
          <MapPin className="h-4 w-4" />
          Marketplace Locale · {normalizedCity}
        </span>
        <h1 className="mt-2 font-display text-3xl font-bold">
          Acheter à {normalizedCity} : boutiques vérifiées &amp; retrait rapide
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-[#DBEAFE]">
          {localStores.length} boutique(s) physique(s) active(s) à {normalizedCity} · {localProducts.length} produits
          disponibles avec Click &amp; Collect ou livraison régionale.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          {['antananarivo', 'fianarantsoa'].map((slug) => (
            <button
              key={slug}
              type="button"
              onClick={() => onNavigate(`/acheter-a/${slug}`)}
              className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold capitalize ${
                normalizedCity.toLowerCase() === slug
                  ? 'bg-[#FACC15] text-[#061A2C]'
                  : 'bg-white/15 text-white hover:bg-white/25'
              }`}
            >
              {slug}
            </button>
          ))}
        </div>
      </div>

      {/* City Stores */}
      <section>
        <h2 className="font-display text-xl font-bold text-[#0A2540]">
          Boutiques vérifiées à {normalizedCity}
        </h2>
        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {localStores.map((st) => (
            <div key={st.id} className="tb-card flex flex-col justify-between p-5">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 text-xs font-bold text-[#16A34A]">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Boutique vérifiée
                  </span>
                  <span className="text-xs font-semibold text-[#0A2540]">
                    ★ {(st.rating ?? 4.8).toFixed(1)} · Rép. {st.responseRate ?? 97}%
                  </span>
                </div>
                <h3 className="mt-2 font-display text-base font-bold text-[#0A2540]">{st.name}</h3>
                <p className="text-xs font-semibold text-[#6D28D9]">{st.specialty}</p>
                <div className="mt-3 space-y-1 text-xs text-slate-600">
                  <p className="flex items-center gap-1.5">
                    <StoreIcon className="h-3.5 w-3.5 text-[#2563EB]" />
                    {st.address || st.city}
                  </p>
                  <p className="flex items-center gap-1.5">
                    <Clock className="h-3.5 w-3.5 text-[#16A34A]" />
                    Expédition moyenne : {st.avgDispatchHours ?? 4}h · {st.openingHours}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigate(`/boutique/${st.slug}`)}
                className="tb-active-btn mt-4 rounded-xl px-4 py-2 text-xs font-semibold"
              >
                Voir le catalogue de la boutique
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* Local Products */}
      <section>
        <div className="flex items-end justify-between">
          <h2 className="font-display text-xl font-bold text-[#0A2540]">
            En stock local à {normalizedCity} ({localProducts.length})
          </h2>
          <button
            type="button"
            onClick={() => onNavigate(buildSearchUrl({ city: normalizedCity }))}
            className="text-xs font-semibold text-[#2563EB] hover:underline"
          >
            Voir tout avec filtres →
          </button>
        </div>
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {localProducts.map((item) => (
            <div key={item.product.id} className="tb-card tb-card-hover flex flex-col overflow-hidden">
              <button
                type="button"
                onClick={() => onNavigate(`/produit/${item.product.id}`)}
                className="aspect-[4/3] w-full bg-[#F1F5F9]"
              >
                {(item.product.images[0] || item.store.image) ? (
                  <img
                    src={item.product.images[0] || item.store.image}
                    alt={item.product.name}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-slate-400">
                    <Package className="h-7 w-7" />
                  </div>
                )}
              </button>
              <div className="flex flex-1 flex-col p-4">
                <p className="text-[11px] font-semibold text-[#6D28D9]">{item.store.name}</p>
                <button
                  type="button"
                  onClick={() => onNavigate(`/produit/${item.product.id}`)}
                  className="mt-1 text-left font-display text-sm font-bold text-[#0A2540] hover:text-[#2563EB]"
                >
                  {item.product.name}
                </button>
                <div className="mt-auto flex items-center justify-between pt-3 text-xs">
                  <span className="font-bold tabular-nums text-[#0A2540]">{formatAriary(item.minPrice)}</span>
                  <span className="inline-flex items-center gap-1 text-[#16A34A] font-semibold">
                    <Truck className="h-3.5 w-3.5" />
                    Retrait 2h
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
