import { slugify } from './rules.ts';
import type {
  AttributeDefinition,
  Category,
  ChannelType,
  Product,
  ProductOffer,
  ProductType,
  ProductVariant,
  SeasonalTag,
  StockRecord,
  Store,
  VolumeTier,
} from './types.ts';

export const STORE_IMAGES = {
  hero: '/src/assets/images/hero_techzone_marketplace_1794860618996.jpg',
  modastyle: '/src/assets/images/store_fashion_modastyle_1794860618960.jpg',
  urbanshoes: '/src/assets/images/store_shoes_urban_1794860619511.jpg',
  technova: '/src/assets/images/store_hardware_technova_1794860621125.jpg',
  infoconnect: '/src/assets/images/store_network_infoconnect_1794860620443.jpg',
  digimedia: '/src/assets/images/store_digital_medialearn_1794860621599.jpg',
  medialearn: '/src/assets/images/store_digital_medialearn_1794860621599.jpg',
  techzone: '/src/assets/images/hero_techzone_marketplace_1794860618996.jpg',
};

/** Curated product photography: each demo cover matches its product family. */
const PRODUCT_COVER_IMAGES = {
  fashion: [
    'https://images.unsplash.com/photo-1594633312681-425c7b97ccd1?auto=format&fit=crop&w=1200&q=85',
    'https://images.unsplash.com/photo-1598032895397-b9472444bf93?auto=format&fit=crop&w=1200&q=85',
    'https://images.unsplash.com/photo-1610652492500-ded49ceeb378?auto=format&fit=crop&w=1200&q=85',
    'https://images.unsplash.com/photo-1617137968427-85924c800a22?auto=format&fit=crop&w=1200&q=85',
    'https://images.unsplash.com/photo-1551028719-00167b16eac5?auto=format&fit=crop&w=1200&q=85',
    'https://images.unsplash.com/photo-1584917865442-de89df76afd3?auto=format&fit=crop&w=1200&q=85',
  ],
  shoes: [
    'https://images.unsplash.com/photo-1542291026-7eec264c27ff?auto=format&fit=crop&w=1200&q=85',
    'https://images.unsplash.com/photo-1552346154-21d32810aba3?auto=format&fit=crop&w=1200&q=85',
    'https://images.unsplash.com/photo-1543163521-1bf539c55dd2?auto=format&fit=crop&w=1200&q=85',
    'https://images.unsplash.com/photo-1525966222134-fcfa99b8ae77?auto=format&fit=crop&w=1200&q=85',
  ],
  computing: [
    'https://images.unsplash.com/photo-1496181133206-80ce9b88a853?auto=format&fit=crop&w=1200&q=85',
    'https://images.unsplash.com/photo-1527443224154-c4a3942d3acf?auto=format&fit=crop&w=1200&q=85',
    'https://images.unsplash.com/photo-1541807084-5c52b6b3adef?auto=format&fit=crop&w=1200&q=85',
    'https://images.unsplash.com/photo-1527814050087-3793815479db?auto=format&fit=crop&w=1200&q=85',
    'https://images.unsplash.com/photo-1588872657578-7efd1f1555ed?auto=format&fit=crop&w=1200&q=85',
  ],
  network: [
    'https://images.unsplash.com/photo-1544197150-b99a580bb7a8?auto=format&fit=crop&w=1200&q=85',
    'https://images.unsplash.com/photo-1558494949-ef010cbdcc31?auto=format&fit=crop&w=1200&q=85',
    'https://images.unsplash.com/photo-1551703599-6b3e8379aa8c?auto=format&fit=crop&w=1200&q=85',
    'https://images.unsplash.com/photo-1557597774-9d273605dfa9?auto=format&fit=crop&w=1200&q=85',
  ],
  digital: [
    'https://images.unsplash.com/photo-1495446815901-a7297e633e8d?auto=format&fit=crop&w=1200&q=85',
    'https://images.unsplash.com/photo-1516321318423-f06f85e504b3?auto=format&fit=crop&w=1200&q=85',
    'https://images.unsplash.com/photo-1456324504439-367cee3b3c32?auto=format&fit=crop&w=1200&q=85',
  ],
  learning: [
    'https://images.unsplash.com/photo-1522202176988-66273c2fd55f?auto=format&fit=crop&w=1200&q=85',
    'https://images.unsplash.com/photo-1509062522246-3755977927d7?auto=format&fit=crop&w=1200&q=85',
    'https://images.unsplash.com/photo-1516321310764-8d7c20b6b3d7?auto=format&fit=crop&w=1200&q=85',
  ],
} as const;

/** Deterministic, relevant cover image for a seeded product. */
export function getCatalogProductCover(storeId: string, productName: string): string {
  const name = productName.toLocaleLowerCase('fr-FR');

  // Verified product packshots for the product types promoted on the home page.
  // These are local assets, so a third-party photo URL can never silently change
  // into an unrelated subject after deployment.
  if (name.includes('mini-pc')) return '/products/mini-pc-workstation.webp';
  if (name.includes('mocassin')) return '/products/mocassin-cuir-cognac.webp';
  if (name.includes('portefeuille')) return '/products/portefeuille-cuir-cognac.webp';
  if (name.includes('switch')) return '/products/switch-poe-8-ports.webp';

  const coverGroup =
    storeId === 'store-modastyle' ? 'fashion'
      : storeId === 'store-urbanshoes' ? 'shoes'
        : storeId === 'store-technova' ? 'computing'
          : storeId === 'store-infoconnect' ? 'network'
            : storeId === 'store-digimedia' ? 'digital'
              : 'learning';
  const covers = PRODUCT_COVER_IMAGES[coverGroup];
  const coverIndex =
    coverGroup === 'fashion'
      ? name.includes('robe') || name.includes('tunique') ? 1
        : name.includes('chemisier') ? 2
          : name.includes('chemise') || name.includes('polo') ? 3
            : name.includes('chino') || name.includes('casquette') ? 4
              : name.includes('sac') || name.includes('portefeuille') ? 5
                : 0
      : coverGroup === 'shoes'
        ? name.includes('runner') ? 1
          : name.includes('basket') ? 2
            : name.includes('derby') || name.includes('mocassin') || name.includes('bottine') ? 3
              : 0
        : coverGroup === 'computing'
          ? name.includes('moniteur') || name.includes('mini-pc') || name.includes('station mobile') ? 1
            : name.includes('clavier') ? 2
              : name.includes('souris') ? 3
                : name.includes('ssd') || name.includes('hub') ? 4
                  : 0
          : coverGroup === 'network'
            ? name.includes('switch') || name.includes('pare-feu') ? 1
              : name.includes('cordon') ? 2
                : name.includes('caméra') ? 3
                  : 0
            : coverGroup === 'digital'
              ? name.includes('playbook') || name.includes('modèles') || name.includes('audit') ? 1
                : name.includes('kit') || name.includes('recueil') ? 2
                  : 0
              : name.includes('atelier') ? 1
                : name.includes('abonnement') || name.includes('licence') ? 2
                  : 0;
  return covers[coverIndex]!;
}

export const INITIAL_STORES: Store[] = [
  {
    id: 'store-modastyle',
    slug: 'modastyle-fianarantsoa',
    name: 'ModaStyle Fianarantsoa',
    city: 'Fianarantsoa',
    specialty: 'Vêtements, pantalons, casquettes & accessoires',
    description: 'Prêt-à-porter contemporain, pantalons chino, casquettes urbaines et maroquinerie artisanale à Fianarantsoa.',
    status: 'active',
    image: STORE_IMAGES.modastyle,
    subscriptionPlan: 'professionnel',
    published: true,
    address: '24 Avenue Printemps, Tsianolondroa, Fianarantsoa 301',
    phone: '+261 34 21 440 10',
    openingHours: 'Lun - Sam · 08h30 - 18h30',
    coordinatesLabel: 'Fianarantsoa Centre · 21°27′S 47°05′E',
    lat: -21.4527,
    lng: 47.0857,
    verified: true,
    rating: 4.8,
    responseRate: 97,
    avgDispatchHours: 4,
    createdAt: '2026-01-10T08:00:00.000Z',
  },
  {
    id: 'store-urbanshoes',
    slug: 'urban-shoes-analakely',
    name: 'Urban Shoes Analakely',
    city: 'Antananarivo — Analakely',
    specialty: 'Chaussures et baskets',
    description: 'Baskets urbaines, bottines en daim et souliers de ville au cœur d’Analakely.',
    status: 'active',
    image: STORE_IMAGES.urbanshoes,
    subscriptionPlan: 'professionnel',
    published: true,
    address: 'Galerie Arcade Lot II A 18, Analakely, Antananarivo 101',
    phone: '+261 32 45 812 30',
    openingHours: 'Lun - Sam · 09h00 - 19h00',
    coordinatesLabel: 'Analakely, Antananarivo · 18°54′S 47°31′E',
    lat: -18.9086,
    lng: 47.5218,
    verified: true,
    rating: 4.7,
    responseRate: 96,
    avgDispatchHours: 3,
    createdAt: '2026-01-12T08:00:00.000Z',
  },
  {
    id: 'store-technova',
    slug: 'technova-informatique',
    name: 'TechNova Informatique',
    city: 'Antananarivo',
    specialty: 'Matériel informatique',
    description: 'Ordinateurs portables, stations de travail, composants et périphériques professionnels.',
    status: 'active',
    image: STORE_IMAGES.technova,
    subscriptionPlan: 'entreprise',
    published: true,
    address: 'Immeuble TanaTech, Rue Ravoninahitriniarivo, Ankorondrano, Antananarivo 101',
    phone: '+261 34 08 900 50',
    openingHours: 'Lun - Sam · 08h30 - 18h00',
    coordinatesLabel: 'Ankorondrano, Antananarivo · 18°53′S 47°31′E',
    lat: -18.8865,
    lng: 47.5255,
    verified: true,
    rating: 4.9,
    responseRate: 99,
    avgDispatchHours: 2,
    createdAt: '2026-01-15T08:00:00.000Z',
  },
  {
    id: 'store-infoconnect',
    slug: 'infoconnect-tana',
    name: 'InfoConnect Tana',
    city: 'Antananarivo',
    specialty: 'Réseau, routeurs et sécurité',
    description: 'Routeurs Wi-Fi 6E, commutateurs managés, pare-feux et équipements de sécurité réseau.',
    status: 'active',
    image: STORE_IMAGES.infoconnect,
    subscriptionPlan: 'entreprise',
    published: true,
    address: 'Lot III G 12, Behoririka IT Plaza, Antananarivo 101',
    phone: '+261 33 19 670 40',
    openingHours: 'Lun - Ven · 08h30 - 17h30 · Sam 09h-13h',
    coordinatesLabel: 'Behoririka, Antananarivo · 18°54′S 47°31′E',
    lat: -18.9032,
    lng: 47.5236,
    verified: true,
    rating: 4.8,
    responseRate: 98,
    avgDispatchHours: 3,
    createdAt: '2026-01-18T08:00:00.000Z',
  },
  {
    id: 'store-digimedia',
    slug: 'digimedia-store',
    name: 'DigiMedia Store',
    city: 'En ligne — Madagascar',
    specialty: 'Ebooks, documents et contenus numériques',
    description: 'Livres numériques, guides techniques, modèles professionnels et documents téléchargeables instantanément.',
    status: 'active',
    image: STORE_IMAGES.digimedia,
    subscriptionPlan: 'professionnel',
    published: true,
    address: 'Hub Numérique Zone Galaxy, Andraharo (Livraison 100% en ligne)',
    phone: '+261 34 62 310 90',
    openingHours: 'Accès et support 7j/7 · Téléchargement instantané',
    coordinatesLabel: 'Zone Galaxy, Andraharo · 18°52′S 47°30′E',
    lat: -18.8768,
    lng: 47.5152,
    verified: true,
    rating: 4.9,
    responseRate: 99,
    avgDispatchHours: 0,
    createdAt: '2026-01-20T08:00:00.000Z',
  },
  {
    id: 'store-medialearn',
    slug: 'medialearn-digital',
    name: 'MediaLearn Digital',
    city: 'En ligne — Madagascar',
    specialty: 'Formations, abonnements et contenus éducatifs',
    description: 'Parcours certifiants, ateliers vidéo et abonnements d’apprentissage continu pour équipes et particuliers.',
    status: 'active',
    image: STORE_IMAGES.medialearn,
    subscriptionPlan: 'professionnel',
    published: true,
    address: 'Campus Digital Andoharanofotsy & Accès Cloud Madagascar',
    phone: '+261 32 74 520 88',
    openingHours: 'Lun - Sam · 08h00 - 20h00 (Plateforme 24h/24)',
    coordinatesLabel: 'Andoharanofotsy, Antananarivo · 18°58′S 47°32′E',
    lat: -18.9724,
    lng: 47.5326,
    verified: true,
    rating: 4.9,
    responseRate: 98,
    avgDispatchHours: 0,
    createdAt: '2026-01-22T08:00:00.000Z',
  },
  {
    id: 'store-techzone-it-solution',
    slug: 'techzone-it-solution',
    name: 'Techzone IT Solution',
    city: 'Fianarantsoa',
    specialty: 'Informatique et solutions numériques',
    description: 'Entreprise malgache spécialisée dans les solutions informatiques et la transformation digitale : développement web et mobile, logiciels de gestion, assistance technique, conseil numérique et intégration de solutions adaptées.',
    status: 'active',
    image: STORE_IMAGES.techzone,
    subscriptionPlan: 'entreprise',
    published: true,
    address: 'Fianarantsoa, Madagascar',
    openingHours: 'Sur rendez-vous',
    coordinatesLabel: 'Fianarantsoa, Madagascar',
    lat: -21.4536,
    lng: 47.0857,
    verified: true,
    createdAt: '2026-01-25T08:00:00.000Z',
  },
];

interface CategoryBlueprint {
  name: string;
  slug: string;
  supportsSize?: boolean;
  banner: string;
  attributes: AttributeDefinition[];
  children: {
    name: string;
    slug?: string;
    supportsSize?: boolean;
    attributes?: AttributeDefinition[];
    leaves: { name: string; slug?: string; supportsSize?: boolean; attributes?: AttributeDefinition[] }[];
  }[];
}

const ALL_CHANNELS: ChannelType[] = ['pos', 'web', 'mobile', 'marketplace'];

const CATEGORY_BLUEPRINTS: CategoryBlueprint[] = [
  {
    name: 'Vêtements & Mode',
    slug: 'vetements-mode',
    supportsSize: true,
    banner: STORE_IMAGES.modastyle,
    attributes: [
      { key: 'matiere', label: 'Matière', values: ['Coton', 'Lin', 'Cuir', 'Laine'], filterable: true },
      { key: 'genre', label: 'Collection', values: ['Femme', 'Homme', 'Unisexe'], filterable: true },
    ],
    children: [
      {
        name: 'Vêtements Femme',
        slug: 'vetements-femme',
        supportsSize: true,
        leaves: [
          { name: 'Vestes & Blazers Femme' },
          { name: 'Robes & Ensembles' },
          { name: 'Chemisiers & Tops' },
        ],
      },
      {
        name: 'Vêtements Homme',
        slug: 'vetements-homme',
        supportsSize: true,
        leaves: [
          { name: 'Chemises & Polos' },
          { name: 'Pantalons Chino' },
          { name: 'Blousons & Surchemises' },
        ],
      },
      {
        name: 'Sacs & Maroquinerie',
        slug: 'sacs-maroquinerie',
        supportsSize: false,
        leaves: [
          { name: 'Sacs Cabas & Tote', supportsSize: false },
          { name: 'Sacs à Dos Urbains', supportsSize: false },
          { name: 'Petite Maroquinerie', supportsSize: false },
        ],
      },
    ],
  },
  {
    name: 'Chaussures & Baskets',
    slug: 'chaussures-baskets',
    supportsSize: true,
    banner: STORE_IMAGES.urbanshoes,
    attributes: [
      { key: 'semelle', label: 'Semelle', values: ['Gomme', 'Cuir', 'EVA'], filterable: true },
      { key: 'usage', label: 'Usage', values: ['Urbain', 'Sport', 'Habillé'], filterable: true },
    ],
    children: [
      {
        name: 'Baskets & Sneakers',
        slug: 'baskets-sneakers',
        supportsSize: true,
        leaves: [
          { name: 'Sneakers Cuir Basse' },
          { name: 'Running & Performance' },
          { name: 'Baskets Montantes' },
        ],
      },
      {
        name: 'Chaussures de Ville',
        slug: 'chaussures-ville',
        supportsSize: true,
        leaves: [
          { name: 'Derbies & Richelieu' },
          { name: 'Mocassins Cuir' },
          { name: 'Bottines Chelsea' },
        ],
      },
      {
        name: 'Sandales & Détente',
        slug: 'sandales-detente',
        supportsSize: true,
        leaves: [
          { name: 'Sandales Cuir' },
          { name: 'Mules & Sabots' },
        ],
      },
    ],
  },
  {
    name: 'Matériel Informatique',
    slug: 'materiel-informatique',
    supportsSize: false,
    banner: STORE_IMAGES.technova,
    attributes: [
      { key: 'garantie', label: 'Garantie', values: ['12 mois', '24 mois', '36 mois'], filterable: true },
      { key: 'etat', label: 'Gamme', values: ['Pro', 'Créateur', 'Bureau'], filterable: true },
    ],
    children: [
      {
        name: 'Ordinateurs Portables',
        slug: 'ordinateurs-portables',
        attributes: [
          { key: 'RAM', label: 'Mémoire RAM', fieldType: 'number', unit: 'Go', values: ['8 Go', '16 Go', '32 Go', '64 Go'], filterable: true, comparable: true, storeVisible: true },
          { key: 'STOCKAGE', label: 'Stockage', fieldType: 'number', unit: 'Go', values: ['256 Go', '512 Go', '1000 Go'], filterable: true, comparable: false, storeVisible: true },
          { key: 'PROCESSEUR', label: 'Processeur', fieldType: 'text', values: [], filterable: false, comparable: false, storeVisible: true },
        ],
        leaves: [
          { name: 'Ultrabooks Professionnels' },
          { name: 'Workstations Mobiles' },
          { name: 'PC Portables Étudiants' },
        ],
      },
      {
        name: 'Bureautique & Écrans',
        slug: 'bureautique-ecrans',
        leaves: [
          { name: 'Moniteurs 4K & IPS' },
          { name: 'Mini-PC & Tours' },
          { name: 'Stations d’Accueil USB-C' },
        ],
      },
      {
        name: 'Périphériques & Stockage',
        slug: 'peripheriques-stockage',
        leaves: [
          { name: 'Claviers Mécaniques' },
          { name: 'Souris Sans Fil' },
          { name: 'SSD NVMe & Disques Externes' },
        ],
      },
    ],
  },
  {
    name: 'Réseau & Sécurité',
    slug: 'reseau-securite',
    supportsSize: false,
    banner: STORE_IMAGES.infoconnect,
    attributes: [
      { key: 'norme', label: 'Norme', values: ['Wi-Fi 6E', 'Wi-Fi 6', '10GbE', 'PoE+'], filterable: true },
    ],
    children: [
      {
        name: 'Routeurs & Wi-Fi',
        slug: 'routeurs-wifi',
        attributes: [
          { key: 'PORTS', label: 'Nombre de ports', fieldType: 'number', values: [], filterable: false, comparable: false, storeVisible: true },
        ],
        leaves: [
          { name: 'Routeurs Wi-Fi 6E' },
          { name: 'Bornes Mesh Entreprise' },
          { name: 'Routeurs 4G/5G Pro' },
        ],
      },
      {
        name: 'Commutation & Câblage',
        slug: 'commutation-cablage',
        leaves: [
          { name: 'Switchs Gigabit Managés' },
          { name: 'Switchs PoE+' },
          { name: 'Cordons & Fibre Optique' },
        ],
      },
      {
        name: 'Sécurité & Vidéosurveillance',
        slug: 'securite-videosurveillance',
        attributes: [
          { key: 'RESOLUTION', label: 'Résolution', fieldType: 'number', unit: 'MP', values: ['2 MP', '4 MP', '8 MP'], filterable: true, comparable: false, storeVisible: true },
        ],
        leaves: [
          { name: 'Pare-feux Matériels' },
          { name: 'Caméras IP PoE' },
        ],
      },
    ],
  },
  {
    name: 'Contenus Numériques',
    slug: 'contenus-numeriques',
    supportsSize: false,
    banner: STORE_IMAGES.digimedia,
    attributes: [
      { key: 'format', label: 'Format', values: ['PDF', 'EPUB', 'Pack Modèles'], filterable: true },
      { key: 'langue', label: 'Langue', values: ['Français', 'Anglais'], filterable: true },
    ],
    children: [
      {
        name: 'Ebooks Techniques',
        slug: 'ebooks-techniques',
        leaves: [
          { name: 'Développement & Cloud', slug: 'developpement-cloud' },
          { name: 'Réseaux & Cybersécurité', slug: 'reseaux-cybersecurite' },
        ],
      },
      {
        name: 'Guides Business & Gestion',
        slug: 'guides-business',
        leaves: [
          { name: 'Comptabilité & Fiscalité', slug: 'comptabilite-fiscalite' },
          { name: 'Commerce & Marketing', slug: 'commerce-marketing' },
        ],
      },
      {
        name: 'Modèles & Ressources',
        slug: 'modeles-ressources',
        leaves: [
          { name: 'Modèles Tableurs & Devis', slug: 'modeles-tableurs-devis' },
        ],
      },
    ],
  },
  {
    name: 'Formations & Abonnements',
    slug: 'formations-abonnements',
    supportsSize: false,
    banner: STORE_IMAGES.medialearn,
    attributes: [
      { key: 'niveau', label: 'Niveau', values: ['Débutant', 'Intermédiaire', 'Avancé'], filterable: true },
      { key: 'acces', label: 'Accès', values: ['À vie', 'Abonnement Annuel', 'Mensuel'], filterable: true },
    ],
    children: [
      {
        name: 'Formations IT & Code',
        slug: 'formations-it-code',
        leaves: [
          { name: 'TypeScript & React', slug: 'typescript-react' },
          { name: 'Administration Linux & Postgres', slug: 'administration-linux-postgres' },
        ],
      },
      {
        name: 'Formations Gestion & Retail',
        slug: 'formations-gestion-retail',
        leaves: [
          { name: 'Gestion de Stock & POS', slug: 'gestion-de-stock-pos' },
          { name: 'Relation Client & CRM', slug: 'relation-client-crm' },
        ],
      },
      {
        name: 'Abonnements Éducatifs',
        slug: 'abonnements-educatifs',
        leaves: [
          { name: 'Pass Campus & Entreprise', slug: 'pass-campus-entreprise' },
        ],
      },
    ],
  },
];

function buildCategories(): Category[] {
  const list: Category[] = [];
  let seq = 1;
  const nextCode = () => `CAT-${String(seq++).padStart(3, '0')}`;

  CATEGORY_BLUEPRINTS.forEach((root, rootIdx) => {
    const rootId = `cat-${root.slug}`;
    list.push({
      id: rootId,
      code: nextCode(),
      slug: root.slug,
      name: root.name,
      parentId: null,
      level: 0,
      status: 'active',
      order: rootIdx + 1,
      description: `Catégorie principale ${root.name}`,
      seoTitle: `${root.name} — TechBoutique`,
      seoDescription: `Découvrez notre sélection ${root.name} sur TechBoutique.`,
      metaTitle: `${root.name} | TechBoutique`,
      metaDescription: `Catalogue vérifié ${root.name} multi-boutiques.`,
      bannerUrl: root.banner,
      showInMenu: true,
      showOnHome: true,
      channels: ALL_CHANNELS,
      attributes: root.attributes,
      supportsSize: root.supportsSize ?? false,
    });

    root.children.forEach((sub, subIdx) => {
      const subSlug = sub.slug ?? slugify(sub.name);
      const subId = `cat-${subSlug}`;
      list.push({
        id: subId,
        code: nextCode(),
        slug: subSlug,
        name: sub.name,
        parentId: rootId,
        level: 1,
        status: 'active',
        order: subIdx + 1,
        description: `${sub.name} dans ${root.name}`,
        seoTitle: `${sub.name} — ${root.name}`,
        seoDescription: `Collection ${sub.name} disponible en boutique et marketplace.`,
        metaTitle: `${sub.name} | TechBoutique`,
        metaDescription: `${sub.name} — Produits actifs et vérifiés.`,
        bannerUrl: root.banner,
        showInMenu: true,
        showOnHome: false,
        channels: ALL_CHANNELS,
        attributes: sub.attributes ?? [],
        supportsSize: sub.supportsSize ?? root.supportsSize ?? false,
      });

      sub.leaves.forEach((leaf, leafIdx) => {
        const leafSlug = leaf.slug ?? slugify(leaf.name);
        const leafId = `cat-${leafSlug}`;
        list.push({
          id: leafId,
          code: nextCode(),
          slug: leafSlug,
          name: leaf.name,
          parentId: subId,
          level: 2,
          status: 'active',
          order: leafIdx + 1,
          description: `${leaf.name} (${sub.name})`,
          seoTitle: `${leaf.name} — TechBoutique`,
          seoDescription: `Achetez ${leaf.name} auprès des vendeurs vérifiés TechBoutique.`,
          metaTitle: `${leaf.name} | TechBoutique`,
          metaDescription: `${leaf.name} disponible sur TechBoutique.`,
          bannerUrl: root.banner,
          showInMenu: false,
          showOnHome: false,
          channels: ALL_CHANNELS,
          attributes: leaf.attributes ?? [],
          supportsSize: leaf.supportsSize ?? sub.supportsSize ?? root.supportsSize ?? false,
        });
      });
    });
  });

  // Ensure exact count = 68 categories (currently 6 + 18 + 44 = 68).
  return list;
}

export const INITIAL_CATEGORIES: Category[] = buildCategories();

interface StoreProductSpec {
  storeId: string;
  totalProducts: number;
  doubleVariantCount: number;
  type: ProductType;
  image: string;
  brands: string[];
  categorySlugs: string[];
  namePrefixes: string[];
  colors: string[];
  sizes?: string[];
  basePrice: number;
  priceStep: number;
}

const STORE_SPECS: StoreProductSpec[] = [
  {
    storeId: 'store-modastyle',
    totalProducts: 24,
    doubleVariantCount: 10,
    type: 'physical',
    image: STORE_IMAGES.modastyle,
    brands: ['ModaStyle', 'Atelier Fianar', 'LinenCraft'],
    categorySlugs: [
      'vestes-blazers-femme',
      'robes-ensembles',
      'chemisiers-tops',
      'chemises-polos',
      'pantalons-chino',
      'blousons-surchemises',
      'sacs-cabas-tote',
      'sacs-a-dos-urbains',
      'petite-maroquinerie',
    ],
    namePrefixes: [
      'Blazer Lin Tailored',
      'Robe Midi Épurée',
      'Chemisier Popeline',
      'Chemise Oxford Coton',
      'Chino Coupe Droite',
      'Surchemise Sergé',
      'Sac Cabas Cuir Camel',
      'Sac à Dos Atelier',
      'Portefeuille Cuir Grainé',
      'Veste Croisée Fianar',
      'Tunique Coton Bio',
      'Polo Piqué Classique',
    ],
    colors: ['Camel', 'Écru', 'Bleu Marine', 'Anthracite'],
    sizes: ['S', 'M', 'L', 'XL'],
    basePrice: 85000,
    priceStep: 12000,
  },
  {
    storeId: 'store-urbanshoes',
    totalProducts: 24,
    doubleVariantCount: 12,
    type: 'physical',
    image: STORE_IMAGES.urbanshoes,
    brands: ['UrbanStep', 'Analakely Walk', 'StrideLab'],
    categorySlugs: [
      'sneakers-cuir-basse',
      'running-performance',
      'baskets-montantes',
      'derbies-richelieu',
      'mocassins-cuir',
      'bottines-chelsea',
      'sandales-cuir',
      'mules-sabots',
    ],
    namePrefixes: [
      'Sneakers Cuir Analakely',
      'Runner Aero Mesh',
      'Basket Montante Studio',
      'Derby Cuir Patiné',
      'Mocassin Souple Tanné',
      'Bottine Daim Urbaine',
      'Sandale Cuir Croisée',
      'Mule Confort Atelier',
    ],
    colors: ['Blanc Cassé', 'Noir Mat', 'Gris Ardoise', 'Cognac'],
    sizes: ['39', '40', '41', '42', '43'],
    basePrice: 145000,
    priceStep: 15000,
  },
  {
    storeId: 'store-technova',
    totalProducts: 28,
    doubleVariantCount: 10,
    type: 'physical',
    image: STORE_IMAGES.technova,
    brands: ['NovaTech', 'ProBook', 'KeyCraft', 'VisionIPS'],
    categorySlugs: [
      'ultrabooks-professionnels',
      'workstations-mobiles',
      'pc-portables-etudiants',
      'moniteurs-4k-ips',
      'mini-pc-tours',
      'stations-d-accueil-usb-c',
      'claviers-mecaniques',
      'souris-sans-fil',
      'ssd-nvme-disques-externes',
    ],
    namePrefixes: [
      'Ordinateur Portable ProBook 14',
      'Station Mobile NovaWork 16',
      'Laptop Étudiant Slim 15',
      'Moniteur IPS 27" 4K UHD',
      'Mini-PC Workstation Ryzen',
      'Hub Station USB-C 11-en-1',
      'Clavier Mécanique Tactile 75%',
      'Souris Précision Sans Fil MX',
      'SSD NVMe Gen4 1 To',
      'Ultrabook Aluminium Air 13',
    ],
    colors: ['Gris Sidéral', 'Argent Anodisé', 'Noir Graphite'],
    basePrice: 320000,
    priceStep: 140000,
  },
  {
    storeId: 'store-infoconnect',
    totalProducts: 24,
    doubleVariantCount: 10,
    type: 'physical',
    image: STORE_IMAGES.infoconnect,
    brands: ['NetCore', 'TanaLink', 'ShieldGate'],
    categorySlugs: [
      'routeurs-wi-fi-6e',
      'bornes-mesh-entreprise',
      'routeurs-4g-5g-pro',
      'switchs-gigabit-manages',
      'switchs-poe',
      'cordons-fibre-optique',
      'pare-feux-materiels',
      'cam-ras-ip-poe',
    ].map((s) => (s === 'cam-ras-ip-poe' ? 'cameras-ip-poe' : s)),
    namePrefixes: [
      'Routeur Wi-Fi 6E AX5400',
      'Borne Mesh Entreprise Tri-Bande',
      'Routeur 5G Dual-SIM Pro',
      'Switch Gigabit 16 Ports Managé',
      'Switch PoE+ 8 Ports Métal',
      'Cordon Patch Cat6A Blindé 5m',
      'Pare-feu UTM TanaGuard',
      'Caméra IP PoE Dôme 4MP',
    ],
    colors: ['Blanc Mat', 'Gris Industriel', 'Noir Rack'],
    basePrice: 110000,
    priceStep: 75000,
  },
  {
    storeId: 'store-digimedia',
    totalProducts: 20,
    doubleVariantCount: 8,
    type: 'digital',
    image: STORE_IMAGES.digimedia,
    brands: ['DigiPress', 'DocuPro', 'TechÉditions'],
    categorySlugs: [
      'developpement-cloud',
      'reseaux-cybersecurite',
      'comptabilite-fiscalite',
      'commerce-marketing',
      'modeles-tableurs-devis',
    ],
    namePrefixes: [
      'Ebook Architecture Cloud & Postgres',
      'Manuel Sécurité Réseau Pratique',
      'Guide Comptabilité & TVA Madagascar',
      'Playbook E-Commerce Multi-Boutiques',
      'Pack Modèles Devis & Factures XLSX',
      'Kit Présentation Corporate 60 Slides',
      'Recueil Bonnes Pratiques TypeScript',
      'Dossier Audit Stock & Inventaire',
    ],
    colors: ['Édition PDF', 'Édition EPUB + PDF'],
    basePrice: 28000,
    priceStep: 9000,
  },
  {
    storeId: 'store-medialearn',
    totalProducts: 20,
    doubleVariantCount: 6,
    type: 'service',
    image: STORE_IMAGES.medialearn,
    brands: ['MediaLearn', 'CampusDigital'],
    categorySlugs: [
      'typescript-react',
      'administration-linux-postgres',
      'gestion-de-stock-pos',
      'relation-client-crm',
      'pass-campus-entreprise',
    ],
    namePrefixes: [
      'Formation Full-Stack TypeScript & React',
      'Atelier Administration PostgreSQL',
      'Maîtrise POS & Gestion de Stock',
      'Parcours CRM & Fidélisation Client',
      'Abonnement Campus Apprenant 12 Mois',
      'Licence Équipe Formation Entreprise',
      'Bootcamp Sécurité API & Auth',
      'Certification Gestion Catalogue Retail',
    ],
    colors: ['Accès Individuel', 'Accès Équipe 5 Postes'],
    basePrice: 65000,
    priceStep: 45000,
  },
];

function resolveCategoryBySlug(slug: string, categories: Category[]): Category {
  const exact = categories.find((c) => c.slug === slug);
  if (exact) return exact;
  const norm = slugify(slug);
  const fuzzy = categories.find((c) => c.slug.includes(norm.slice(0, 8)));
  return fuzzy ?? categories[0];
}

function buildCatalogEntities(): {
  products: Product[];
  variants: ProductVariant[];
  stock: StockRecord[];
} {
  const products: Product[] = [];
  const variants: ProductVariant[] = [];
  const stock: StockRecord[] = [];
  const catMap = new Map(INITIAL_CATEGORIES.map((c) => [c.id, c]));

  const techRams = ['8 Go', '16 Go', '32 Go'];
  const techStorages = ['256 Go SSD', '512 Go SSD', '1 To NVMe'];

  let prodIdx = 1;
  let varIdx = 1;

  for (const spec of STORE_SPECS) {
    const storeName = INITIAL_STORES.find((s) => s.id === spec.storeId)?.name ?? 'TechBoutique';
    for (let i = 0; i < spec.totalProducts; i++) {
      const catSlug = spec.categorySlugs[i % spec.categorySlugs.length];
      const category = resolveCategoryBySlug(catSlug, INITIAL_CATEGORIES);
      const brand = spec.brands[i % spec.brands.length];
      const basePrefix = spec.namePrefixes[i % spec.namePrefixes.length];
      const prefix =
        spec.storeId === 'store-modastyle' && catSlug === 'petite-maroquinerie' && i >= 12
          ? 'Casquette Urbaine Sergé'
          : spec.storeId === 'store-modastyle' && catSlug === 'pantalons-chino' && i >= 12
            ? 'Pantalon Chino Coupe Droite'
            : basePrefix;
      const edition = Math.floor(i / spec.namePrefixes.length) + 1;
      const suffix = edition > 1 ? ` Série ${edition}` : i === 0 ? '' : ` ${String(i + 1).padStart(2, '0')}`;
      const productId = `prod-${String(prodIdx).padStart(3, '0')}`;
      const skuBase = `TB-${spec.storeId.replace('store-', '').slice(0, 3).toUpperCase()}-${String(prodIdx).padStart(3, '0')}`;
      const barcodeBase = `200940${String(prodIdx).padStart(6, '0')}`;
      const price = spec.basePrice + (i % 6) * spec.priceStep;

      // Deterministic promo (~30% of products), new arrivals (~25%), best sellers (~20%), recommended (~25%)
      const hasPromo = prodIdx % 3 === 0 || prodIdx % 7 === 0;
      const discountPercent = hasPromo ? (prodIdx % 2 === 0 ? 15 : 10) : 0;
      const promoPrice = discountPercent > 0 ? Math.round((price * (100 - discountPercent)) / 100) : undefined;
      const isNew = prodIdx % 4 === 1;
      const isBestSeller = prodIdx % 5 === 2;
      const isRecommended = prodIdx % 4 === 0;
      const rating = Number((4.2 + ((prodIdx * 7) % 9) * 0.1).toFixed(1));
      const reviewCount = 4 + ((prodIdx * 3) % 28);
      const salesCount = (isBestSeller ? 85 : 14) + ((prodIdx * 5) % 60);

      // Check if this specific category supports sizes (clothing / shoes only, NOT bags)
      const isClothingOrShoes =
        (spec.storeId === 'store-modastyle' || spec.storeId === 'store-urbanshoes') &&
        category.supportsSize === true;

      const isHardware = spec.storeId === 'store-technova';
      const isNetwork = spec.storeId === 'store-infoconnect';
      const defaultRam = isHardware ? techRams[i % techRams.length] : undefined;
      const defaultStorage = isHardware ? techStorages[i % techStorages.length] : undefined;

      const warranty =
        isHardware || isNetwork
          ? 'Garantie constructeur 24 mois atelier Antananarivo'
          : spec.type === 'physical'
            ? 'Garantie conformité 6 mois'
            : 'Mises à jour incluses 12 mois';
      const returnPolicy =
        spec.type === 'physical'
          ? 'Retours acceptés sous 14 jours (article non utilisé, emballage d’origine)'
          : 'Assistance technique & remplacement de fichier garanti sous 7 jours';
      const deliveryEstimate =
        spec.type === 'physical'
          ? 'Livraison 24-48h Antananarivo · 3-5j Régions · Retrait boutique 2h'
          : 'Livraison numérique instantanée dès confirmation du paiement';

      const specs = [
        { label: 'Marque', value: brand },
        { label: 'Catégorie', value: category.name },
        { label: 'Boutique vendeuse', value: storeName },
        ...(isHardware && defaultRam ? [{ label: 'Mémoire RAM', value: defaultRam }] : []),
        ...(isHardware && defaultStorage ? [{ label: 'Stockage', value: defaultStorage }] : []),
        ...(isNetwork ? [{ label: 'Norme réseau', value: 'Wi-Fi 6E / Gigabit Ethernet' }] : []),
        ...(spec.storeId === 'store-modastyle' ? [{ label: 'Matière principale', value: 'Fibre sélectionnée / Finition atelier' }] : []),
        ...(spec.storeId === 'store-urbanshoes' ? [{ label: 'Semelle & Tige', value: 'Gomme haute adhérence / Cuir traité' }] : []),
        ...(spec.type !== 'physical' ? [{ label: 'Format & Accès', value: spec.type === 'digital' ? 'PDF + EPUB + Modèles cloud' : 'Vidéo HD + Audio + Attestation' }] : []),
      ];

      const digitalModules =
        spec.type === 'digital'
          ? [
              {
                id: `${productId}-mod-1`,
                title: `${prefix} — Manuel Complet (PDF)`,
                format: 'pdf' as const,
                durationLabel: '148 pages',
                sizeLabel: '14.2 Mo',
                previewText: `Extrait officiel : Introduction structurée, fiches pratiques et checklists prêtes à l’emploi pour ${prefix}.`,
                downloadFileName: `${slugify(prefix)}-manuel.txt`,
              },
              {
                id: `${productId}-mod-2`,
                title: 'Pack Modèles & Annexes Modifiables',
                format: 'pdf' as const,
                durationLabel: '12 fiches',
                sizeLabel: '6.8 Mo',
                previewText: 'Tableaux de suivi, gabarits prêts à adapter et guide d’utilisation rapide.',
                downloadFileName: `${slugify(prefix)}-modeles.txt`,
              },
              {
                id: `${productId}-mod-3`,
                title: 'Synthèse Audio de Révision (MP3)',
                format: 'audio' as const,
                durationLabel: '24 min',
                sizeLabel: '22.4 Mo',
                previewText: 'Résumé audio narré en français pour réviser les points clés en mobilité.',
                downloadFileName: `${slugify(prefix)}-audio-notes.txt`,
              },
            ]
          : spec.type === 'service'
            ? [
                {
                  id: `${productId}-mod-1`,
                  title: 'Module 1 · Fondamentaux & Architecture',
                  format: 'video' as const,
                  durationLabel: '38 min',
                  sizeLabel: 'Streaming HD',
                  previewText: `Présentation des objectifs pédagogiques et démonstration guidée pour ${prefix}.`,
                  downloadFileName: `${slugify(prefix)}-module-1-support.txt`,
                },
                {
                  id: `${productId}-mod-2`,
                  title: 'Module 2 · Cas Pratiques & Mise en Production',
                  format: 'formation' as const,
                  durationLabel: '52 min',
                  sizeLabel: 'Atelier interactif',
                  previewText: 'Exercices pas-à-pas, étude de cas réelle et grille d’auto-évaluation.',
                  downloadFileName: `${slugify(prefix)}-exercices.txt`,
                },
                {
                  id: `${productId}-mod-3`,
                  title: 'Support de Cours & Fiche Certifiante (PDF)',
                  format: 'pdf' as const,
                  durationLabel: '86 pages',
                  sizeLabel: '9.5 Mo',
                  previewText: 'Support intégral téléchargeable pour préparation à l’évaluation finale.',
                  downloadFileName: `${slugify(prefix)}-support-cours.txt`,
                },
              ]
            : undefined;

      const seasonalPool: SeasonalTag[] = ['rentree', 'fetes', 'soldes', 'local'];
      const seasonalTag: SeasonalTag | undefined =
        prodIdx % 3 === 1 ? seasonalPool[prodIdx % seasonalPool.length] : undefined;
      const isSponsored = prodIdx === 49 || prodIdx === 77 || prodIdx === 1 || prodIdx === 25;

      const supportsB2BVolume =
        isHardware || isNetwork || spec.storeId === 'store-medialearn' || spec.storeId === 'store-modastyle';
      const volumeTiers: VolumeTier[] | undefined = supportsB2BVolume
        ? [
            { minQty: 5, unitPrice: Math.round(price * 0.92) },
            { minQty: 15, unitPrice: Math.round(price * 0.85) },
            { minQty: 30, unitPrice: Math.round(price * 0.78) },
          ]
        : undefined;

      const product: Product = {
        id: productId,
        storeId: spec.storeId,
        categoryId: category.id,
        reference: `REF-${String(prodIdx).padStart(4, '0')}`,
        sku: skuBase,
        barcode: barcodeBase,
        name: `${prefix}${suffix}`,
        brand,
        shortDescription: `${prefix}${suffix} · ${brand} · ${storeName}`,
        description: `${prefix}${suffix} par ${brand}. Sélection contrôlée et distribuée par ${storeName}. Qualité vérifiée en entrepôt avant expédition ou mise à disposition immédiate.`,
        type: spec.type,
        price,
        ...(promoPrice ? { promoPrice, discountPercent } : {}),
        tvaRate: 20,
        status: 'active',
        published: true,
        marketplaceVisible: true,
        channels: ALL_CHANNELS,
        images: [getCatalogProductCover(spec.storeId, `${prefix}${suffix}`)],
        attributes: {
          marque: brand,
          categorie: category.name,
          ...(defaultRam ? { ram: defaultRam } : {}),
          ...(defaultStorage ? { stockage: defaultStorage } : {}),
        },
        isNew,
        isBestSeller,
        isRecommended,
        ...(isSponsored ? { isSponsored } : {}),
        ...(seasonalTag ? { seasonalTag } : {}),
        ...(volumeTiers ? { volumeTiers } : {}),
        rating,
        reviewCount,
        salesCount,
        warranty,
        returnPolicy,
        deliveryEstimate,
        videoPreviewLabel: `Aperçu interactif 360° & fiche technique · ${prefix}`,
        specs,
        ...(digitalModules ? { digitalModules } : {}),
        createdAt: `2026-02-${String((i % 25) + 1).padStart(2, '0')}T10:00:00.000Z`,
        updatedAt: `2026-03-${String((i % 25) + 1).padStart(2, '0')}T10:00:00.000Z`,
      };
      products.push(product);

      const variantCount = i < spec.doubleVariantCount ? 2 : 1;
      for (let v = 0; v < variantCount; v++) {
        const variantId = `var-${String(varIdx).padStart(3, '0')}`;
        const color = spec.colors[(i + v) % spec.colors.length];
        const size = isClothingOrShoes && spec.sizes ? spec.sizes[(i + v) % spec.sizes.length] : undefined;
        const storage = isHardware ? techStorages[(i + v) % techStorages.length] : undefined;
        const ram = isHardware ? techRams[(i + v) % techRams.length] : undefined;
        const variantPrice = v === 1 ? Math.round(price * 1.05) : price;
        const variantPromoPrice =
          discountPercent > 0 ? Math.round((variantPrice * (100 - discountPercent)) / 100) : undefined;
        const variantName = size
          ? `${color} · Taille ${size}`
          : isHardware && ram && storage
            ? `${color} · ${ram} · ${storage}`
            : color;

        const variant: ProductVariant = {
          id: variantId,
          productId,
          storeId: spec.storeId,
          sku: `${skuBase}-V${v + 1}`,
          barcode: `200950${String(varIdx).padStart(6, '0')}`,
          name: variantName,
          color,
          ...(size ? { size } : {}),
          ...(storage ? { storage } : {}),
          ...(ram ? { ram } : {}),
          price: variantPrice,
          ...(variantPromoPrice ? { promoPrice: variantPromoPrice } : {}),
          status: 'active',
          attributes: {
            couleur: color,
            ...(size ? { taille: size } : {}),
            ...(storage ? { stockage: storage } : {}),
            ...(ram ? { ram } : {}),
          },
        };
        variants.push(variant);

        // No fake physical stock for digital or service products
        if (spec.type === 'physical') {
          const available = 6 + ((prodIdx * 3 + v * 5) % 28);
          stock.push({
            id: `stk-${String(varIdx).padStart(3, '0')}`,
            productId,
            variantId,
            storeId: spec.storeId,
            available,
            reserved: prodIdx % 5 === 0 ? 2 : 0,
            incoming: prodIdx % 7 === 0 ? 10 : 0,
            blocked: 0,
            alertThreshold: 5,
          });
        }

        varIdx++;
      }

      prodIdx++;
    }
  }

  // Attach deterministic complementary product links (cross-sell)
  for (let idx = 0; idx < products.length; idx++) {
    const p = products[idx];
    const partner1 = products[(idx + 5) % products.length];
    const partner2 = products[(idx + 17) % products.length];
    const partner3 = products[(idx + 33) % products.length];
    p.complementaryProductIds = [partner1.id, partner2.id, partner3.id].filter((id) => id !== p.id);
  }

  // Ensure exact counts: 140 products, 196 variants, 68 categories, 6 stores
  void catMap;
  return { products, variants, stock };
}

function buildInitialOffers(
  stores: Store[],
  products: Product[],
  variants: ProductVariant[],
  stock: StockRecord[],
): ProductOffer[] {
  const storeMap = new Map(stores.map((s) => [s.id, s]));
  const stockByVariant = new Map(stock.map((st) => [st.variantId, st]));
  const offers: ProductOffer[] = [];

  for (const prod of products) {
    const mainStore = storeMap.get(prod.storeId);
    const firstVar = variants.find((v) => v.productId === prod.id);
    if (!mainStore || !firstVar) continue;

    const varStk = prod.type === 'physical' ? stockByVariant.get(firstVar.id)?.available ?? 8 : 999;
    const basePrice = firstVar.price;
    const promoPrice = firstVar.promoPrice;

    offers.push({
      id: `off-${prod.id}-main`,
      productId: prod.id,
      storeId: mainStore.id,
      storeName: mainStore.name,
      storeCity: mainStore.city,
      verified: Boolean(mainStore.verified ?? true),
      responseRate: mainStore.responseRate ?? 98,
      price: basePrice,
      promoPrice,
      stock: varStk,
      dispatchDays: prod.type === 'physical' ? 1 : 0,
      deliveryFee: prod.type === 'physical' ? 8000 : 0,
      condition: 'Neuf',
      warranty: prod.warranty || 'Garantie boutique 12 mois',
      returnPolicy: prod.returnPolicy || 'Retours sous 14 jours',
    });

    // Add competing verified store offer on cross-compatible categories (hardware <-> network, fashion <-> shoes, digital <-> learn)
    let competitorId: string | null = null;
    if (prod.storeId === 'store-technova') competitorId = 'store-infoconnect';
    else if (prod.storeId === 'store-infoconnect') competitorId = 'store-technova';
    else if (prod.storeId === 'store-modastyle' && !prod.name.toLowerCase().includes('robe')) competitorId = 'store-urbanshoes';
    else if (prod.storeId === 'store-urbanshoes') competitorId = 'store-modastyle';
    else if (prod.storeId === 'store-digimedia') competitorId = 'store-medialearn';
    else if (prod.storeId === 'store-medialearn') competitorId = 'store-digimedia';

    if (competitorId) {
      const compStore = storeMap.get(competitorId);
      if (compStore) {
        const compPrice = Math.round(basePrice * 1.03);
        offers.push({
          id: `off-${prod.id}-alt`,
          productId: prod.id,
          storeId: compStore.id,
          storeName: compStore.name,
          storeCity: compStore.city,
          verified: Boolean(compStore.verified ?? true),
          responseRate: compStore.responseRate ?? 97,
          price: compPrice,
          ...(promoPrice ? { promoPrice: Math.round(promoPrice * 1.02) } : {}),
          stock: prod.type === 'physical' ? Math.max(3, Math.floor(varStk / 2) + 2) : 999,
          dispatchDays: prod.type === 'physical' ? 2 : 0,
          deliveryFee: prod.type === 'physical' ? 6000 : 0,
          condition: 'Neuf',
          warranty: prod.warranty || 'Garantie boutique partenaire',
          returnPolicy: prod.returnPolicy || 'Retours sous 14 jours',
        });
      }
    }
  }

  return offers;
}

const built = buildCatalogEntities();
export const INITIAL_PRODUCTS: Product[] = built.products;
export const INITIAL_VARIANTS: ProductVariant[] = built.variants;
export const INITIAL_STOCK: StockRecord[] = built.stock;
export const INITIAL_OFFERS: ProductOffer[] = buildInitialOffers(
  INITIAL_STORES,
  INITIAL_PRODUCTS,
  INITIAL_VARIANTS,
  INITIAL_STOCK,
);
